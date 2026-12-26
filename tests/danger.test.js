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
    assert.equal(app.shown('#emergency-note-look'), false, words);
  }
});

test('if the rules file did not load, the app still works and always warns', async (t) => {
  const app = await open(t, 'service-request', { without: 'danger-rules.js' });
  app.type('#service-notes', 'new outlet');
  assert.equal(app.shown('#emergency-note'), true);
  app.window.eval("navigateTo('maintenance')");
  app.click('[data-service="annual"]');
  app.type('#maint-model', 'Guardian');
  assert.equal(app.shown('#maint-emergency-note'), true);
  assert.deepEqual(app.errors, []);
});

// ── The third review ──
const REVIEW_MISSED = ['there is smoke coming from the panel you installed last year', 'the gas line is leaking', 'there is smoke when I turn on the breaker',
  'my panel won\'t stop smoking', 'I got a shock when I opened the panel', 'generator is running in my basement', 'he touched the wire and can\'t let go'];
test('the review\'s missed messages show the red warning while typing, and the request is sent as an emergency', async (t) => {
  const app = await open(t, 'service-request');
  for (const words of REVIEW_MISSED) {
    app.type('#service-notes', words);
    assert.equal(app.shown('#emergency-note'), true, words);
  }
  for (const words of ['I live on Smoky Hill Rd', 'my name is Ash Burns', 'breaker popped', 'your phone line is down', 'I was shocked at the price']) {
    app.type('#service-notes', words);
    assert.equal(app.shown('#emergency-note'), false, words);
    assert.equal(app.shown('#emergency-note-look'), false, words);
  }
});

test('possible danger shows the shorter 911 warning, in both languages, and not the red one', async (t) => {
  const app = await open(t, 'service-request');
  for (const words of ['basement is flooding', 'carbon monoxide alarm', 'is it dangerous if the outlet is loose']) {
    app.type('#service-notes', words);
    assert.equal(app.shown('#emergency-note'), false, words);
    assert.equal(app.shown('#emergency-note-look'), true, words);
    inBothLanguages(app.text('#emergency-note-look'));
  }
  app.type('#service-notes', 'need two outlets in the garage');
  assert.equal(app.shown('#emergency-note-look'), false);
});

test('danger typed in the generator model box shows the warning', async (t) => {
  const app = await open(t, 'maintenance');
  app.click('[data-service="annual"]');
  assert.equal(app.shown('#maint-emergency-note'), false);
  app.type('#maint-model', 'generator is on fire');
  assert.equal(app.shown('#maint-emergency-note'), true);
  inBothLanguages(app.text('#maint-emergency-note'));
  app.type('#maint-model', 'Guardian 22kW');
  assert.equal(app.shown('#maint-emergency-note'), false);
  assert.equal(app.shown('#maint-emergency-note-look'), false);
});

test('the "too many questions" answer carries the 911 line and the office number', async (t) => {
  const app = await open(t, 'chat', { server: () => ({ status: 429, body: { success: false, error: 'too fast' } }) });
  app.type('#chat-input', 'the thing by the stairs is acting up');
  app.click('#chat-send');
  await app.until(() => app.shown('#chat-messages .error'), 'the answer');
  const answer = app.text('#chat-messages .error');
  assert.match(answer, /wait a minute/i);
  assert.match(answer, /441-7499/);
  inBothLanguages(answer);
});

test('possible danger in the chat with no answer from the server still shows the 911 warning', async (t) => {
  const app = await open(t, 'chat', { server: () => ({ status: 502, body: { success: false } }) });
  app.type('#chat-input', 'basement is flooding');
  app.click('#chat-send');
  await app.until(() => !app.$('#chat-send').disabled);
  inBothLanguages(app.text('#chat-messages'));
});

// ── Copilot's review of the third-review fixes ──
test('danger typed in an address box shows the warning on both forms; a surname in the name box does not', async (t) => {
  const app = await open(t, 'service-request');
  app.type('#service-address', '12 Example St, the garage is on fire');
  assert.equal(app.shown('#emergency-note'), true);
  app.type('#service-address', '12345 E Smoky Hill Rd, Aurora');
  assert.equal(app.shown('#emergency-note'), false);
  app.type('#service-name', 'Tom Sparks');
  assert.equal(app.shown('#emergency-note'), false);
  assert.equal(app.shown('#emergency-note-look'), false);
  app.window.eval("navigateTo('maintenance')");
  app.click('[data-service="annual"]');
  app.type('#maint-address', 'smoke coming from the generator at 12 Example St');
  assert.equal(app.shown('#maint-emergency-note'), true);
});

test('possible danger in the chat shows the short warning before the answer comes, and only once', async (t) => {
  let release;
  const app = await open(t, 'chat', {
    server: () => new Promise((done) => { release = () => done({ status: 200, body: { success: true, data: { response: `${app.window.PHOENIX_DANGER.IF_NOW}\n\nThe answer.` } } }); })
  });
  app.type('#chat-input', 'basement is flooding');
  app.click('#chat-send');
  await app.until(() => Boolean(release), 'the request');
  inBothLanguages(app.text('#chat-messages .error'));
  release();
  await app.until(() => /The answer\./.test(app.text('#chat-messages')));
  assert.equal(app.text('#chat-messages').split('If this is happening now').length, 2, 'shown once');
});

test('certain danger in the chat: the full warning is not repeated when the answer comes', async (t) => {
  const app = await open(t, 'chat', {
    server: () => ({ status: 200, body: { success: true, data: { response: `${app.window.PHOENIX_DANGER.SAFETY_FIRST}\n\nThe answer.` } } })
  });
  app.type('#chat-input', 'the gas line is leaking');
  app.click('#chat-send');
  await app.until(() => /The answer\./.test(app.text('#chat-messages')));
  assert.equal(app.text('#chat-messages').split('Leave the area now').length, 2, 'shown once');
});

test('every failure text in a chat bubble carries the 911 line, once, in both languages', async (t) => {
  const failures = [
    () => ({ status: 401, body: {} }),
    () => ({ status: 429, body: {} }),
    () => ({ status: 502, body: {} }),
    () => ({ status: 200, body: '<html>' }),
    () => { throw new TypeError('Failed to fetch'); },
    () => new Promise(() => {})
  ];
  for (const server of failures) {
    const app = await open(t, 'chat', { server });
    const { DANGER_LINE } = app.window.PHOENIX_DANGER;
    app.type('#chat-input', 'do you install ev chargers');
    app.click('#chat-send');
    await app.until(() => app.window.document.querySelector('.chat-bubble.error'), 'the failure text');
    const bubble = app.$('.chat-bubble.error').textContent;
    assert.equal(bubble.split(DANGER_LINE).length, 2, bubble);
    assert.match(bubble, /441-7499/);
  }
});
