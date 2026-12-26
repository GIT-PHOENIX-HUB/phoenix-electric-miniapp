import assert from 'node:assert/strict';
import test from 'node:test';
import { accepted, openApp } from './helpers/app.js';

const answer = (text) => ({ status: 200, body: { success: true, data: { response: text } } });
async function openChat(t, options) {
  const app = await openApp(options);
  t.after(app.close);
  app.window.eval("navigateTo('chat')");
  return app;
}
function ask(app, question) {
  app.type('#chat-input', question);
  app.click('#chat-send');
}

test('a question gets its answer, shown as plain text', async (t) => {
  const app = await openChat(t, { server: () => answer('<img src=x onerror=alert(1)> Yes') });
  ask(app, 'Do you install EV chargers?');
  await app.until(() => /Yes/.test(app.text('#chat-messages')));
  assert.equal(app.requests[0].path, '/api/miniapp/chat');
  assert.equal(app.requests[0].body.message, 'Do you install EV chargers?');
  assert.equal(app.window.document.querySelector('#chat-messages img'), null);
});

test('the screen does not promise that a person reads the chat', async (t) => {
  const app = await openChat(t, { server: () => answer('ok') });
  assert.match(app.text('#screen-chat'), /automated/i);
  assert.doesNotMatch(app.text('#screen-chat'), /a real person reviews/i);
});

test('when the chat fails or stalls, the question is handed back to send again', async (t) => {
  for (const server of [
    () => ({ status: 502, body: { success: false } }),
    () => { throw new TypeError('Failed to fetch'); },
    () => new Promise(() => {}),
    () => ({ status: 200, body: '<html>' })
  ]) {
    const app = await openChat(t, { server });
    ask(app, 'Hello?');
    await app.until(() => /955-0284/.test(app.text('#chat-messages')));
    await app.until(() => !app.$('#chat-send').disabled);
    assert.equal(app.$('#chat-input').value, 'Hello?');
    assert.equal(app.shown('#chat-typing'), false);
  }
});

test('chat without a Telegram sign-in explains itself and sends nothing', async (t) => {
  const app = await openChat(t, { telegram: { initData: '' }, server: () => answer('x') });
  ask(app, 'Hello?');
  await app.until(() => /955-0284/.test(app.text('#chat-messages')));
  assert.equal(app.requests.length, 0);
});

test('a chat turns into a service request without retyping (assisted intake)', async (t) => {
  const app = await openChat(t, { server: (path) => (path.endsWith('chat') ? answer('We can help.') : accepted()) });
  assert.equal(app.shown('#chat-to-request'), false);
  ask(app, 'My panel is buzzing');
  await app.until(() => app.shown('#chat-to-request'));
  ask(app, 'It is a 100 amp panel');
  await app.until(() => app.requests.length === 2 && !app.$('#chat-send').disabled);
  app.click('#chat-to-request');
  assert.equal(app.screen(), 'service-request');
  assert.equal(app.$('#service-notes').value, 'My panel is buzzing\nIt is a 100 amp panel');
});

test('contact details typed once are filled in on the other forms', async (t) => {
  const app = await openApp({ server: () => accepted() });
  t.after(app.close);
  assert.equal(app.$('#service-name').value, 'Test Customer');
  app.type('#service-name', 'Sample Person');
  app.type('#service-phone', '7205550123');
  app.type('#service-address', '100 Example St');
  assert.equal(app.$('#gen-name').value, 'Sample Person');
  assert.equal(app.$('#maint-phone').value, '7205550123');
  assert.equal(app.$('#maint-address').value, '100 Example St');
  assert.equal(app.window.localStorage.length, 0);
});

test('links and bot buttons open the right screen', async (t) => {
  for (const [value, screen] of [
    ['service', 'service-request'], ['generator', 'generator-sizing'], ['generac', 'generator-sizing'],
    ['maintenance', 'maintenance'], ['maint', 'maintenance'], ['question', 'chat'], ['nonsense', 'home']
  ]) {
    const button = await openApp({ url: `https://app.example/miniapp/?startapp=${value}` });
    const link = await openApp({ telegram: { initDataUnsafe: { start_param: value } } });
    t.after(button.close);
    t.after(link.close);
    assert.deepEqual([button.screen(), link.screen()], [screen, screen]);
  }
});

test('the Telegram back button is wired once and goes home', async (t) => {
  const app = await openApp();
  t.after(app.close);
  for (const screen of ['maintenance', 'chat', 'about']) app.window.eval(`navigateTo('${screen}')`);
  assert.equal(app.calls.backHandlers.length, 1);
  assert.equal(app.calls.back, 'shown');
  app.calls.backHandlers[0]();
  assert.equal(app.screen(), 'home');
  assert.equal(app.calls.back, 'hidden');
});

test('every input has a label and every icon-only button has a name', async (t) => {
  const app = await openApp();
  t.after(app.close);
  for (const input of app.window.document.querySelectorAll('input:not([type=checkbox]), textarea, select')) {
    assert.ok(input.labels.length > 0 || input.getAttribute('aria-label'), input.id);
  }
  for (const button of app.window.document.querySelectorAll('button')) {
    assert.ok(button.getAttribute('aria-label') || /[a-z0-9]/i.test(button.textContent), button.outerHTML);
  }
});
