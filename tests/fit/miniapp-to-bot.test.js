/**
 * The real app screens, sending through the real bot, to a stand-in runtime.
 * Needs a copy of phoenix-echo-bot beside this one with `npm ci` done, or its
 * path in ECHO_BOT_DIR. Run with `npm run test:fit`.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fill, openApp } from '../helpers/app.js';

const botDir = resolve(process.env.ECHO_BOT_DIR || fileURLToPath(new URL('../../../phoenix-echo-bot', import.meta.url)));
const helpers = resolve(botDir, 'tests/helpers/stand-ins.js');
// Fail rather than skip: a fit test that quietly did not run proves nothing.
if (!existsSync(helpers)) throw new Error(`No phoenix-echo-bot build with stand-ins at ${botDir}. Set ECHO_BOT_DIR.`);
const { signInitData, startGateway, startStandInModel, startStandInRuntime } = await import(pathToFileURL(helpers));

let runtime;
let model;
let gateway;
before(async () => {
  [runtime, model] = await Promise.all([startStandInRuntime(), startStandInModel()]);
  gateway = await startGateway({ runtimeUrl: runtime.url, modelUrl: model.url });
});
after(async () => {
  await gateway?.close();
  await Promise.all([runtime?.close(), model?.close()]);
});
beforeEach(() => {
  runtime.state.mode = 'ok';
  runtime.state.requests.length = 0;
});

async function open(t, screen, { initData = signInitData(), afterAnswer = (answer) => answer } = {}) {
  const app = await openApp({
    telegram: { initData },
    server: async (path, body, init) => {
      const response = await fetch(gateway.url + path, { method: 'POST', headers: init.headers, body: init.body });
      return afterAnswer({ status: response.status, body: await response.json() });
    }
  });
  t.after(app.close);
  app.window.eval(`navigateTo('${screen}')`);
  return app;
}

test('both repos hold the same request contract', () => {
  const read = (file) => {
    const { about, ...requests } = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok(about);
    return requests;
  };
  assert.deepEqual(
    read(new URL('../../contract/submissions.json', import.meta.url)),
    read(resolve(botDir, 'tests/fixtures/miniapp-submissions.json'))
  );
});

for (const [screen, fillForm, submit, path] of [
  ['service-request', fill.service, '#service-submit', '/v1/intake/service-request'],
  ['generator-sizing', fill.generator, '#gen-submit', '/v1/intake/generator-lead'],
  ['maintenance', fill.maintenance, '#maint-submit', '/v1/intake/maintenance']
]) {
  test(`${screen}: reaches the runtime and the customer sees its receipt`, async (t) => {
    const app = await open(t, screen);
    fillForm(app);
    app.click(submit);
    await app.until(() => app.screen() === 'success', 'success screen');
    assert.deepEqual(runtime.state.requests.map((r) => r.url), [path]);
    assert.equal(runtime.state.requests[0].body.name, 'Test Customer');
    assert.match(app.text('#success-reference'), /R-1/);
  });
}

test('a question is answered', async (t) => {
  const app = await open(t, 'chat');
  app.type('#chat-input', 'Do you install EV chargers?');
  app.click('#chat-send');
  await app.until(() => /we install EV chargers/.test(app.text('#chat-messages')));
});

test('bad request: the bot refuses it and the app marks the field', async (t) => {
  const app = await open(t, 'service-request');
  fill.service(app);
  // Get past the app's own check to prove the bot's works on its own.
  app.window.eval('contactProblems = () => ({})');
  app.type('#service-phone', '555');
  app.click('#service-submit');
  await app.until(() => app.$('#service-phone').getAttribute('aria-invalid') === 'true');
  assert.equal(runtime.state.requests.length, 0);
});

test('repeated request: the answer is lost, the app retries, one job is stored', async (t) => {
  let lost = 0;
  const app = await open(t, 'service-request', {
    afterAnswer: (answer) => {
      if (lost++ === 0) throw new TypeError('connection dropped after the bot accepted it');
      return answer;
    }
  });
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.equal(app.requests.length, 2);
  assert.equal(runtime.state.requests.length, 1);
  assert.match(app.text('#success-reference'), /R-1/);
});

test('server down: the app says it was not sent, and Try Again works once it is back', async (t) => {
  runtime.state.mode = 'down';
  const app = await open(t, 'service-request');
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.shown('#screen-service-request .retry-btn'), 'retry button');
  assert.equal(app.screen(), 'service-request');
  runtime.state.mode = 'ok';
  app.click('#screen-service-request .retry-btn');
  await app.until(() => app.screen() === 'success');
});

test('an expired sign-in tells the customer to reopen the app', async (t) => {
  const app = await open(t, 'service-request', {
    initData: signInitData({ authDate: Math.floor(Date.now() / 1000) - 7200 })
  });
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => /open it again/.test(app.text('#screen-service-request .send-status')));
  assert.equal(runtime.state.requests.length, 0);
});
