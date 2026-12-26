/**
 * The real app screens, through the real bot, into the real Phoenix runtime code.
 * Only Telegram, the AI model and the customers are made up. Run `npm run test:real` with:
 *   PHOENIX_RUNTIME_DIR     the runtime's python-runtime folder
 *   PHOENIX_RUNTIME_PYTHON  a Python with its requirements.lock installed (default python3)
 *   ECHO_BOT_DIR            phoenix-echo-bot, if it is not beside this repo
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fill, openApp } from '../helpers/app.js';

const runtimeDir = process.env.PHOENIX_RUNTIME_DIR;
if (!runtimeDir) throw new Error('Set PHOENIX_RUNTIME_DIR to the python-runtime folder.');
const botDir = resolve(process.env.ECHO_BOT_DIR || fileURLToPath(new URL('../../../phoenix-echo-bot', import.meta.url)));
const { TEST_BOT_TOKEN, signInitData, startGateway, startStandInModel, startStandInTelegram } = await import(
  pathToFileURL(resolve(botDir, 'tests/helpers/stand-ins.js'))
);

async function startRealRuntime(botToken) {
  const probe = createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  const child = spawn(process.env.PHOENIX_RUNTIME_PYTHON || 'python3', ['-B', '-m', 'uvicorn', 'phoenix.runtime.app:gateway', '--port', String(port)], {
    cwd: runtimeDir,
    env: { PATH: process.env.PATH, HOME: tmpdir(), ...(botToken && { PHOENIX_TELEGRAM_BOT_TOKEN: botToken }) },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let output = '';
  child.stderr.on('data', (chunk) => { output += chunk; });
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  for (;;) {
    try {
      if ((await fetch(`${url}/healthz`)).ok) break;
    } catch { /* still starting */ }
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill();
      throw new Error(`runtime did not start:\n${output}`);
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  return { url, close: () => child.kill() };
}

let runtime;
let runtimeWithoutToken;
let model;
let telegram;
let bot;
let botWithBadRuntime;
let botWithoutAlerts;
before(async () => {
  [runtime, runtimeWithoutToken, model, telegram] = await Promise.all([
    startRealRuntime(TEST_BOT_TOKEN), startRealRuntime(''), startStandInModel(), startStandInTelegram()
  ]);
  const start = (runtimeUrl, chat) => startGateway({
    runtimeUrl,
    modelUrl: model.url,
    env: {
      PHOENIX_TELEGRAM_ENABLED: 'true', PHOENIX_TELEGRAM_API_BASE_URL: telegram.url,
      PHOENIX_MINIAPP_NOTIFY_CHAT_ID: chat, PHOENIX_RUNTIME_TIMEOUT_MS: '5000', PHOENIX_RUNTIME_TOKEN: ''
    }
  });
  [bot, botWithBadRuntime, botWithoutAlerts] = await Promise.all([
    start(runtime.url, '99'), start(runtimeWithoutToken.url, '99'), start(runtime.url, '')
  ]);
});
after(async () => {
  await Promise.all([bot, botWithBadRuntime, botWithoutAlerts].map((gateway) => gateway?.close()));
  await Promise.all([runtime, runtimeWithoutToken, model, telegram].map((server) => server?.close()));
});
beforeEach(() => { telegram.state.sent.length = 0; });

async function send(t, gateway, screen, fillForm, submit) {
  const app = await openApp({
    speed: 5,
    telegram: { initData: signInitData() },
    server: async (path, body, init) => {
      const response = await fetch(gateway.url + path, { method: 'POST', headers: init.headers, body: init.body });
      return { status: response.status, body: await response.json() };
    }
  });
  t.after(app.close);
  app.window.eval(`navigateTo('${screen}')`);
  fillForm(app);
  app.click(submit);
  await app.until(() => app.screen() === 'success' || app.shown(`#screen-${screen} .send-status .call-link`), 'an answer', 10000);
  return app;
}
const recordFile = (gateway) => join(gateway.workspace, '.phoenix-intake/requests.jsonl');
const FORMS = [
  ['service-request', fill.service, '#service-submit', /Panel hums at night/],
  ['generator-sizing', fill.generator, '#gen-submit', /14kW Guardian/],
  ['maintenance', fill.maintenance, '#maint-submit', /Gate code needed/]
];

for (const [screen, fillForm, submit, detail] of FORMS) {
  test(`${screen}: the placeholder runtime does not pass for a received request; staff get all of it`, async (t) => {
    const app = await send(t, bot, screen, fillForm, submit);
    assert.match(app.text('#screen-success'), /Request Saved.*alerted our staff.*PE-\w{8}/);
    assert.doesNotMatch(app.text('#screen-success'), /received/i);
    const reference = app.text('#success-reference').replace('Reference: ', '');
    const [note] = telegram.state.sent;
    const saved = readFileSync(recordFile(bot), 'utf8').split('\n').find((line) => line.includes(reference));
    for (const text of [note.text, saved]) {
      for (const part of ['Test Customer', '(720) 555-0123', reference]) assert.ok(text.includes(part), part);
      assert.match(text, detail);
    }
    assert.equal(statSync(recordFile(bot)).mode & 0o777, 0o600);
  });

  test(`${screen}: with staff alerts off the customer is told to call`, async (t) => {
    const app = await send(t, botWithoutAlerts, screen, fillForm, submit);
    assert.equal(app.screen(), screen);
    assert.match(app.text(`#screen-${screen} .send-status`), /call us now.*no person has been told.*441-7499/i);
  });
}

test('a runtime without the bot token is not blamed on the customer', async (t) => {
  const app = await send(t, botWithBadRuntime, ...FORMS[0].slice(0, 3));
  assert.match(app.text('#screen-success'), /Request Saved/);
  assert.match(botWithBadRuntime.output(), /Set the same PHOENIX_TELEGRAM_BOT_TOKEN on the runtime/);
});

test('the app never suggests a smaller generator than the runtime does for the same load', async (t) => {
  const app = await openApp();
  t.after(app.close);
  let compared = 0;
  for (const homeSize of ['under_1500', '1500_2500', '2500_3500', '3500_4500']) {
    for (const watts of [400, 4300, 6999, 7999, 8000, 9000, 13999, 14000, 21999, 22000]) {
      for (const coverage of ['essential', 'managed', 'full']) {
        const shown = app.window.eval(`sizeGenerator(${JSON.stringify({ homeSize, watts: [watts], coverage })})`);
        const response = await fetch(`${runtime.url}/v1/intake/size`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': signInitData() },
          body: JSON.stringify({ sqft: shown.sqft, load_watts: shown.watts, coverage, name: 'Test Customer', phone: '7205550123' })
        });
        const { recommended } = await response.json();
        compared += 1;
        if (shown.recommended) assert.ok(shown.recommended.kw >= recommended.kw, `${homeSize} ${watts} ${coverage}`);
        else assert.equal(recommended.kw, 26);
      }
    }
  }
  assert.equal(compared, 120);
});
