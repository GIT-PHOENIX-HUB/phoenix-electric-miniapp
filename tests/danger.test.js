import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accepted, openApp } from './helpers/app.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const inBothLanguages = (text) => {
  assert.match(text, /call 911/);
  assert.match(text, /llame (primero )?al 911/);
};
async function open(t, screen, options = {}) {
  const app = await openApp({ server: () => accepted(), ...options });
  t.after(app.close);
  app.window.eval(`navigateTo('${screen}')`);
  return app;
}

test('the shared danger rules are the version both repositories agreed on', () => {
  const hash = createHash('sha256').update(read('../miniapp/danger-rules.js')).digest('hex');
  assert.equal(hash, read('../contract/danger-rules.sha256').trim(),
    'danger-rules.js changed. Copy it to src/danger-rules.js in phoenix-echo-bot and put the new sha256 in both repositories.');
});

test('every form and the chat always show the 911 line, before anything is typed', async (t) => {
  const app = await openApp();
  t.after(app.close);
  for (const screen of ['service-request', 'generator-sizing', 'maintenance', 'chat']) {
    app.window.eval(`navigateTo('${screen}')`);
    const line = `#screen-${screen} .danger-line`;
    assert.equal(app.shown(line), true, screen);
    assert.match(app.text(line), /In danger\? Leave and call 911/);
    inBothLanguages(app.text(line));
    assert.equal(app.$(`${line} a`).getAttribute('href'), 'tel:911');
  }
});

for (const words of ['hay una fuga de gas en la cocina', 'my house is on fier', 'there is a fire up in my attic', 'uele a gas', 'me dio una descarga eléctrica', 'CO alarm reads 90']) {
  test(`"${words}" shows 911 in English and Spanish while typing and in the chat`, async (t) => {
    const app = await open(t, 'service-request');
    assert.equal(app.shown('#emergency-note'), false);
    app.type('#service-notes', words);
    assert.equal(app.shown('#emergency-note'), true);
    inBothLanguages(app.text('#emergency-note'));
    app.window.eval("navigateTo('chat')");
    app.type('#chat-input', words);
    app.click('#chat-send');
    inBothLanguages(app.text('#chat-messages .error'));
    await app.until(() => !app.$('#chat-send').disabled);
  });
}

test('every hidden 911 notice in the page is in both languages', async (t) => {
  const app = await open(t, 'home');
  const notices = [...app.window.document.querySelectorAll('.notice.danger')];
  assert.equal(notices.length, 3);
  for (const notice of notices) inBothLanguages(notice.textContent.replace(/\s+/g, ' '));
});

test('everyday words do not show the warning', async (t) => {
  const app = await open(t, 'service-request');
  for (const words of ['fire pit outlet', 'smoke detector install quote', 'gas range circuit', 'fire up the generator', 'enchufe para la fogata', 'cotización para detectores de humo']) {
    app.type('#service-notes', words);
    assert.equal(app.shown('#emergency-note'), false, words);
  }
});

test('if the rules file did not load, the app still works and always warns', async (t) => {
  const app = await open(t, 'service-request', { without: 'danger-rules.js' });
  app.type('#service-notes', 'new outlet');
  assert.equal(app.shown('#emergency-note'), true);
  assert.deepEqual(app.errors, []);
});
