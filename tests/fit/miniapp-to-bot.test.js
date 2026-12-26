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
const { signInitData, startGateway, startStandInModel, startStandInRuntime, startStandInTelegram } = await import(pathToFileURL(helpers));

let runtime;
let model;
let telegram;
let gateway;
before(async () => {
  [runtime, model, telegram] = await Promise.all([startStandInRuntime(), startStandInModel(), startStandInTelegram()]);
  gateway = await startGateway({
    runtimeUrl: runtime.url,
    modelUrl: model.url,
    env: {
      PHOENIX_TELEGRAM_ENABLED: 'true', PHOENIX_TELEGRAM_API_BASE_URL: telegram.url, PHOENIX_MINIAPP_NOTIFY_CHAT_ID: '99'
    }
  });
});
after(async () => {
  await gateway?.close();
  await Promise.all([runtime?.close(), model?.close(), telegram?.close()]);
});
beforeEach(() => {
  runtime.state.mode = 'ok';
  runtime.state.requests.length = 0;
  telegram.state.failFor = [];
  telegram.state.sent.length = 0;
});

async function open(t, screen, { initData = signInitData(), afterAnswer = (answer) => answer } = {}) {
  const app = await openApp({
    speed: 5,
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

test('server down: the request is saved and staff are told, and the app says exactly that', async (t) => {
  runtime.state.mode = 'down';
  const app = await open(t, 'service-request');
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.match(app.text('#screen-success'), /Request Saved.*alerted our staff.*PE-\w{8}/);
  assert.match(telegram.state.sent[0].text, /\(720\) 555-0123/);
});

test('no person can be told: the app says to call, and Try Again works once staff can be reached', async (t) => {
  runtime.state.mode = 'scaffold';
  telegram.state.failFor = ['99'];
  const app = await open(t, 'service-request');
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.shown('#screen-service-request .retry-btn'), 'retry button', 8000);
  assert.match(app.text('#screen-service-request .send-status'), /call us now.*no person has been told/i);
  telegram.state.failFor = [];
  app.click('#screen-service-request .retry-btn');
  await app.until(() => app.screen() === 'success');
  assert.match(app.text('#success-title'), /Request Saved/);
});

test('the office sees the same generator, load and total as the customer', async (t) => {
  runtime.state.mode = 'scaffold';
  const app = await open(t, 'generator-sizing');
  fill.generator(app);
  const shown = app.text('#sizing-results');
  app.click('#gen-submit');
  await app.until(() => app.screen() === 'success');
  const note = telegram.state.sent[0].text;
  assert.match(shown, /Generac 14kW Guardian.*\$13,517\.76/);
  assert.match(shown, /5\.\d kW/);
  for (const part of ['Customer was shown: Generac 14kW Guardian', 'Total shown: $13517.76', `Load: ${shown.match(/5\.\d kW/)[0]}`, 'Home size: 2500 sq ft']) {
    assert.ok(note.includes(part), part);
  }
});

test('the app and the bot agree on which words mean danger', async (t) => {
  const { looksLikeEmergency } = await import(pathToFileURL(resolve(botDir, 'src/emergency.js')));
  const app = await open(t, 'home');
  for (const [text, expected] of [
    ['my panel is smoking', true], ['downed power line', true], ['I smell gas', true], ['the line is down', true], ['I got shocked', true],
    ['the smoke alarm is going off', true], ['CO detector going off', true], ['add a CO detector', false], ['hay humo', true], ['install smoke detectors', false], ['spark plugs', false],
    ['burned out light', false], ['natural gas generator', false], ['', false]
  ]) {
    assert.equal(looksLikeEmergency(text), expected, text);
    assert.equal(app.window.PHOENIX_DANGER.looksLikeEmergency(text), expected, text);
  }
  // One rule set, two copies.
  assert.ok(
    readFileSync(new URL('../../miniapp/danger-rules.js', import.meta.url))
      .equals(readFileSync(resolve(botDir, 'src/danger-rules.js'))),
    'miniapp/danger-rules.js and src/danger-rules.js in phoenix-echo-bot must be the same file'
  );
  const { about, ...sets } = JSON.parse(readFileSync(resolve(botDir, 'tests/fixtures/danger-messages.json'), 'utf8'));
  assert.ok(about);
  let compared = 0;
  for (const { danger, ordinary } of Object.values(sets)) for (const [, , text] of [...danger, ...ordinary]) {
    assert.equal(app.window.PHOENIX_DANGER.looksLikeEmergency(text), looksLikeEmergency(text), text);
    compared += 1;
  }
  assert.ok(compared > 600);
});

test('danger the review found missing: the app warns, before and after sending, and staff get an emergency', async (t) => {
  runtime.state.mode = 'scaffold';
  for (const notes of ['hay una fuga de gas en la cocina', 'my house is on fier', 'there is a fire up in my attic']) {
    telegram.state.sent.length = 0;
    const app = await open(t, 'service-request');
    fill.service(app);
    app.type('#service-notes', notes);
    assert.equal(app.shown('#emergency-note'), true, notes);
    app.click('#service-submit');
    await app.until(() => app.screen() === 'success');
    assert.equal(app.shown('#success-emergency'), true, notes);
    assert.match(telegram.state.sent[0].text, /^🚨 POSSIBLE EMERGENCY/);
  }
});

test('a gas leak in the app chat, in Spanish, reaches staff', async (t) => {
  telegram.state.sent.length = 0;
  const app = await open(t, 'chat');
  app.type('#chat-input', 'hay una fuga de gas en la cocina');
  app.click('#chat-send');
  await app.until(() => telegram.state.sent.some((note) => /POSSIBLE EMERGENCY[\s\S]*fuga de gas/.test(note.text)));
  await app.until(() => !app.$('#chat-send').disabled);
});

test('a home over 4,500 sq ft: the office sees that an electrician must size it', async (t) => {
  runtime.state.mode = 'scaffold';
  const app = await open(t, 'generator-sizing');
  fill.generator(app);
  app.click('[data-size="over_4500"]');
  app.click('#calculate-btn');
  app.click('#gen-submit');
  await app.until(() => app.screen() === 'success');
  const note = telegram.state.sent[0].text;
  assert.match(note, /Customer was shown: no size, the home is larger than the app covers/);
  assert.match(note, /OVER 4,500 sq ft.*electrician must size/);
  assert.doesNotMatch(note, /Generac \d|\$/);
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
