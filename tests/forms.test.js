import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accepted, fill, openApp, savedOnBot } from './helpers/app.js';

const contract = JSON.parse(readFileSync(new URL('../contract/submissions.json', import.meta.url), 'utf8'));
const FORMS = [
  { kind: 'service_request', screen: 'service-request', fill: fill.service, submit: '#service-submit', phone: '#service-phone' },
  { kind: 'generator_lead', screen: 'generator-sizing', fill: fill.generator, submit: '#gen-submit', phone: '#gen-phone' },
  { kind: 'maintenance_request', screen: 'maintenance', fill: fill.maintenance, submit: '#maint-submit', phone: '#maint-phone' }
];

async function openForm(form, options) {
  const app = await openApp(options);
  app.window.eval(`navigateTo('${form.screen}')`);
  return app;
}

for (const form of FORMS) {
  test(`${form.kind}: sends exactly what the bot expects and shows the reference`, async (t) => {
    const app = await openForm(form, { server: () => accepted('R-77') });
    t.after(app.close);
    form.fill(app);
    app.click(form.submit);
    await app.until(() => app.screen() === 'success', 'success screen');
    const [request] = app.requests;
    assert.equal(request.path, '/api/miniapp/submit');
    assert.equal(request.headers['X-Telegram-Init-Data'], 'stand-in-signed-data');
    assert.match(request.body.submissionId, /^[\w-]{8,64}$/);
    assert.deepEqual(
      { ...request.body, submissionId: '' },
      { ...contract[form.kind], submissionId: '' }
    );
    assert.match(app.text('#screen-success'), /R-77/);
    assert.deepEqual(app.errors, []);
  });

  test(`${form.kind}: a server that is down is retried, then reported honestly`, async (t) => {
    let up = false;
    const app = await openForm(form, {
      server: () => (up ? accepted() : { status: 502, body: { success: false, error: 'Backend unreachable' } })
    });
    t.after(app.close);
    form.fill(app);
    app.click(form.submit);
    const status = `#screen-${form.screen} .send-status`;
    await app.until(() => app.shown(`${status} .retry-btn`), 'retry button');
    assert.equal(app.requests.length, 3);
    assert.equal(app.screen(), form.screen);
    assert.match(app.text(status), /could not confirm that your request arrived/i);
    assert.match(app.text(status), /\(720\) 441-7499/);
    assert.equal(app.calls.sendData.length, 0);
    assert.equal(app.$(form.phone).value, '(720) 555-0123');

    up = true;
    app.click(`${status} .retry-btn`);
    await app.until(() => app.screen() === 'success', 'success screen');
    assert.equal(new Set(app.requests.map((r) => r.body.submissionId)).size, 1);
  });

  test(`${form.kind}: a bad phone number is pointed out and nothing is sent`, async (t) => {
    const app = await openForm(form, { server: () => accepted() });
    t.after(app.close);
    form.fill(app);
    app.type(form.phone, '555-0123');
    app.click(form.submit);
    assert.equal(app.requests.length, 0);
    assert.equal(app.$(form.phone).getAttribute('aria-invalid'), 'true');
    const error = app.$(`#${app.$(form.phone).getAttribute('aria-describedby')}`);
    assert.match(error.textContent, /10-digit/);
    assert.equal(app.window.document.activeElement, app.$(form.phone));
    app.type(form.phone, '7205550123');
    assert.equal(app.$(form.phone).getAttribute('aria-invalid'), null);
  });
}

const [service, , maintenance] = FORMS;

test('an empty service form lists every missing answer', async (t) => {
  const app = await openForm(service, { telegram: { initDataUnsafe: {} }, server: () => accepted() });
  t.after(app.close);
  app.click('#service-submit');
  const errors = [...app.window.document.querySelectorAll('#screen-service-request .field-error')]
    .map((node) => node.textContent).filter(Boolean);
  assert.equal(errors.length, 3);
  assert.equal(app.requests.length, 0);
});

test('a missing choice is announced with the button that gets focus', async (t) => {
  const app = await openForm(service, { server: () => accepted() });
  t.after(app.close);
  app.click('#service-submit');
  const focused = app.window.document.activeElement;
  assert.equal(focused, app.$('[data-cat="lighting"]'));
  assert.match(app.$(`#${focused.getAttribute('aria-describedby')}`).textContent, /choose what you need/);
  app.click('[data-cat="panels"]');
  assert.equal(focused.getAttribute('aria-describedby'), null);
});

test('any reference the bot can return is shown', async (t) => {
  for (const [receipt, shown] of [[{ approval_id: 'A-9' }, 'Reference: A-9'], [{ id: 7 }, 'Reference: 7']]) {
    const app = await openForm(service, { server: () => ({ status: 200, body: { success: true, data: { received: true, receipt } } }) });
    t.after(app.close);
    fill.service(app);
    app.click('#service-submit');
    await app.until(() => app.screen() === 'success');
    assert.equal(app.text('#success-reference'), shown);
  }
});

test('an answer without a receipt number is not shown as success', async (t) => {
  for (const receipt of [{ status: 'queued' }, undefined]) {
    const app = await openForm(service, { server: () => ({ status: 200, body: { success: true, data: { received: true, receipt } } }) });
    t.after(app.close);
    fill.service(app);
    app.click('#service-submit');
    await app.until(() => app.shown('#screen-service-request .call-link'));
    assert.equal(app.screen(), 'service-request');
    assert.match(app.text('#screen-service-request .send-status'), /could not confirm.*call/i);
    assert.equal(app.requests.length, 1);
  }
});

for (const form of FORMS) {
  test(`${form.kind}: saved and sent to staff is shown as exactly that, never as received`, async (t) => {
    const app = await openForm(form, { server: () => savedOnBot() });
    t.after(app.close);
    form.fill(app);
    app.click(form.submit);
    await app.until(() => app.screen() === 'success');
    const words = app.text('#screen-success');
    assert.match(words, /Request Saved.*alerted our staff.*Nothing is booked yet.*441-7499.*PE-TEST2345/);
    assert.doesNotMatch(words, /received|we have your/i);
  });

  test(`${form.kind}: when no person was told, or nothing was saved, the customer is told to call`, async (t) => {
    for (const [answer, words] of [
      [savedOnBot({ alerted: false }), /call us now.*PE-TEST2345.*no person has been told/i],
      [savedOnBot({ saved: false, alerted: false }), /not saved.*call us/i],
      [savedOnBot({ saved: false, alerted: true }), /not saved.*call us/i]
    ]) {
      const app = await openForm(form, { server: () => answer });
      t.after(app.close);
      form.fill(app);
      app.click(form.submit);
      const status = `#screen-${form.screen} .send-status`;
      await app.until(() => app.shown(`${status} .call-link`));
      assert.equal(app.screen(), form.screen);
      assert.match(app.text(status), words);
      assert.equal(app.$(`${status} .call-link`).getAttribute('href'), 'tel:+17204417499');
      assert.equal(app.requests.length, 1);
    }
  });
}

test('an emergency always shows 911 first: before sending, on every result, picked or only typed', async (t) => {
  const answers = [accepted(), savedOnBot(), savedOnBot({ alerted: false }), savedOnBot({ saved: false }), { status: 401, body: {} }, { status: 502, body: {} }];
  for (const typed of [false, true]) {
    for (const answer of answers) {
      const app = await openForm(service, { server: () => answer });
      t.after(app.close);
      fill.service(app);
      if (typed) app.type('#service-notes', 'My panel is smoking');
      else app.click('[data-urgency="emergency"]');
      assert.equal(app.shown('#emergency-note'), true);
      app.click('#service-submit');
      const box = '#screen-service-request .send-status';
      await app.until(() => app.screen() === 'success' || app.shown(`${box} .call-link`));
      const where = app.screen() === 'success' ? '#success-emergency' : `${box} .danger`;
      assert.equal(app.shown(where), true);
      assert.match(app.text(where), /Leave the area now and call 911 first/);
    }
  }
  const booking = await openForm(maintenance, { server: () => savedOnBot() });
  t.after(booking.close);
  fill.maintenance(booking);
  assert.equal(booking.shown('#maint-emergency-note'), false);
  booking.type('#maint-notes', 'I smell gas by the generator');
  assert.equal(booking.shown('#maint-emergency-note'), true);
});

test('double tapping submit sends one request', async (t) => {
  const app = await openForm(service, { server: () => accepted() });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.equal(app.requests.length, 1);
});

test('sending the same details again after success keeps the ID, so the bot sees a repeat', async (t) => {
  const app = await openForm(service, { server: () => accepted() });
  t.after(app.close);
  fill.service(app);
  for (let round = 0; round < 2; round += 1) {
    app.window.eval("navigateTo('service-request')");
    app.click('#service-submit');
    await app.until(() => app.screen() === 'success');
  }
  assert.equal(app.requests[0].body.submissionId, app.requests[1].body.submissionId);
});

test('a server that never answers is given up on', async (t) => {
  const app = await openForm(service, { server: () => new Promise(() => {}) });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.shown('#screen-service-request .retry-btn'), 'retry button');
  assert.equal(app.requests.length, 3);
});

test('a dead connection is retried and then works', async (t) => {
  let tries = 0;
  const app = await openForm(service, {
    server: () => {
      tries += 1;
      if (tries < 3) throw new TypeError('Failed to fetch');
      return accepted();
    }
  });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.equal(tries, 3);
});

test('an answer that is not a real receipt is never shown as success', async (t) => {
  for (const answer of [{ status: 200, body: '<html>' }, { status: 200, body: {} }, { status: 200, body: { success: true, data: {} } }]) {
    const app = await openForm(service, { server: () => answer });
    t.after(app.close);
    fill.service(app);
    app.click('#service-submit');
    await app.until(() => app.shown('#screen-service-request .retry-btn'));
    assert.equal(app.screen(), 'service-request');
  }
});

test('changing the details after a failure makes a new request', async (t) => {
  let up = false;
  const app = await openForm(service, { server: () => (up ? accepted() : { status: 503, body: {} }) });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.shown('#screen-service-request .retry-btn'));
  const failedId = app.requests[0].body.submissionId;
  up = true;
  app.type('#service-notes', 'Something else');
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.notEqual(app.requests.at(-1).body.submissionId, failedId);
});

test('Try Again sends what the form says now, as a new request if it changed', async (t) => {
  let up = false;
  const app = await openForm(service, { server: () => (up ? accepted() : { status: 503, body: {} }) });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.shown('#screen-service-request .retry-btn'));
  const failed = app.requests[0].body;
  up = true;
  app.type('#service-phone', '7205550188');
  app.click('#screen-service-request .retry-btn');
  await app.until(() => app.screen() === 'success');
  assert.equal(app.requests.at(-1).body.phone, '7205550188');
  assert.notEqual(app.requests.at(-1).body.submissionId, failed.submissionId);
});

test('problems the server finds are shown on the right field', async (t) => {
  const app = await openForm(maintenance, {
    server: () => ({ status: 400, body: { success: false, data: { fields: { phone: 'Server says no.', preferredDate: 'Pick another day.' } } } })
  });
  t.after(app.close);
  fill.maintenance(app);
  app.click('#maint-submit');
  await app.until(() => app.$('#maint-phone').getAttribute('aria-invalid') === 'true');
  assert.match(app.text('#screen-maintenance'), /Server says no\..*Pick another day\./s);
  assert.equal(app.requests.length, 1);
});

test('an old sign-in and too many requests each say what to do, without hammering the server', async (t) => {
  for (const [status, words] of [[401, /close this app and open it again/i], [403, /set up wrong on our side.*call us/i], [429, /wait a minute/i]]) {
    const app = await openForm(service, { server: () => ({ status, body: {} }) });
    t.after(app.close);
    fill.service(app);
    app.click('#service-submit');
    await app.until(() => app.shown('#screen-service-request .send-status'));
    await app.until(() => words.test(app.text('#screen-service-request .send-status')));
    assert.equal(app.requests.length, 1);
  }
});

test('opened from a chat keyboard button, the request goes through Telegram and says so', async (t) => {
  const app = await openForm(service, { telegram: { initData: '' }, server: () => accepted() });
  t.after(app.close);
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.calls.sendData.length === 1);
  assert.equal(app.requests.length, 0);
  assert.equal(JSON.parse(app.calls.sendData[0]).category, 'panels');
  assert.doesNotMatch(app.text('#screen-service-request .send-status'), /submitted/i);
  assert.match(app.text('#screen-service-request .send-status'), /reply in the chat/i);
});

test('opened outside Telegram, the app says it cannot send and gives the phone number', async (t) => {
  for (const options of [{ noTelegram: true }, { telegram: { initData: '', platform: 'unknown' } }]) {
    const app = await openForm(service, { ...options, server: () => accepted() });
    t.after(app.close);
    fill.service(app);
    app.click('#service-submit');
    await app.until(() => /Telegram/.test(app.text('#screen-service-request .send-status')));
    assert.match(app.text('#screen-service-request .send-status'), /441-7499/);
    assert.equal(app.requests.length + app.calls.sendData.length, 0);
    assert.deepEqual(app.errors, []);
  }
});

test('choosing Emergency tells the customer to call', async (t) => {
  const app = await openForm(service, { server: () => accepted() });
  t.after(app.close);
  assert.equal(app.shown('#emergency-note'), false);
  app.click('[data-urgency="emergency"]');
  assert.equal(app.shown('#emergency-note'), true);
  assert.match(app.text('#emergency-note'), /911.*\(720\) 441-7499/);
});

test('a shared location is sent, and a refused one is explained', async (t) => {
  const manager = (location) => ({
    isLocationAvailable: true,
    init(done) { done(); },
    getLocation(done) { done(location); }
  });
  const app = await openForm(service, {
    telegram: { LocationManager: manager({ latitude: 39.7, longitude: -104.9 }) }, server: () => accepted()
  });
  t.after(app.close);
  fill.service(app);
  app.click('.location-btn');
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.deepEqual({ ...app.requests[0].body.location }, { lat: 39.7, lng: -104.9 });

  const refused = await openForm(service, { telegram: { LocationManager: manager(null) }, server: () => accepted() });
  t.after(refused.close);
  refused.click('.location-btn');
  assert.match(refused.text('#location-note'), /type your address/i);
});

test('the booking screen is clear that a chosen day is not confirmed', async (t) => {
  const app = await openForm(maintenance, { server: () => accepted() });
  t.after(app.close);
  assert.equal(app.shown('#maint-form'), false);
  app.click('[data-service="battery"]');
  assert.match(app.text('#maint-form'), /not booked until we confirm/i);
  assert.ok(app.$('#maint-date').min > new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  app.type('#maint-name', 'Test Customer');
  app.type('#maint-phone', '7205550123');
  app.type('#maint-date', '2020-01-01');
  app.click('#maint-submit');
  assert.equal(app.requests.length, 0);
  assert.equal(app.$('#maint-date').getAttribute('aria-invalid'), 'true');
});

/** A phone whose location answers only when the test says so. */
function slowLocation() {
  const waiting = [];
  return {
    answer: (location) => waiting.shift()(location),
    manager: { isLocationAvailable: true, init(done) { done(); }, getLocation(done) { waiting.push(done); } }
  };
}

test('a location that failed the second time is not sent from the first time', async (t) => {
  const phone = slowLocation();
  const app = await openApp({ telegram: { LocationManager: phone.manager }, server: () => accepted() });
  t.after(app.close);
  app.window.eval("navigateTo('service-request')");
  fill.service(app);
  app.click('.location-btn');
  phone.answer({ latitude: 39.7, longitude: -104.9 });
  app.click('.location-btn');
  phone.answer(null);
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.equal(app.requests[0].body.location, null);
});

test('a request with no address waits for the location; a typed address, or a phone that never answers, does not hold it', async (t) => {
  const start = async () => {
    const phone = slowLocation();
    const app = await openApp({ telegram: { LocationManager: phone.manager }, server: () => accepted() });
    t.after(app.close);
    app.window.eval("navigateTo('service-request')");
    fill.service(app);
    app.type('#service-address', '');
    app.click('.location-btn');
    app.click('#service-submit');
    assert.match(app.text('#screen-service-request'), /still looking for your location/i);
    assert.equal(app.requests.length, 0);
    return { app, phone };
  };
  const sent = async (app) => {
    app.click('#service-submit');
    await app.until(() => app.screen() === 'success');
    return app.requests[0].body.location;
  };
  const found = await start();
  found.phone.answer({ latitude: 39.7, longitude: -104.9 });
  assert.deepEqual({ ...await sent(found.app) }, { lat: 39.7, lng: -104.9 });

  const typed = await start();
  typed.app.type('#service-address', '100 Example St');
  assert.equal(await sent(typed.app), null);

  const never = await start();
  await never.app.until(() => /could not get your location/i.test(never.app.text('#location-note')));
  assert.equal(await sent(never.app), null);
});

test('a receipt numbered 0 is still a receipt', async (t) => {
  const app = await openApp({ server: () => accepted(0) });
  t.after(app.close);
  app.window.eval("navigateTo('service-request')");
  fill.service(app);
  app.click('#service-submit');
  await app.until(() => app.screen() === 'success');
  assert.match(app.text('#success-title'), /Request Received/);
  assert.match(app.text('#success-reference'), /Reference: 0$/);
});

test('screen readers hear the question with every set of choices', async (t) => {
  const app = await openApp();
  t.after(app.close);
  const sets = [...app.window.document.querySelectorAll('.category-grid, .urgency-row, .size-options, .circuit-grid, .maint-list')];
  assert.equal(sets.length, 7);
  for (const set of sets) {
    assert.equal(set.getAttribute('role'), 'group');
    const label = app.window.document.getElementById(set.getAttribute('aria-labelledby'));
    assert.ok(label?.textContent.trim(), set.className);
  }
});
