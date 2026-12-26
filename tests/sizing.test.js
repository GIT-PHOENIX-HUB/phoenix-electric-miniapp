import assert from 'node:assert/strict';
import test from 'node:test';
import { accepted, openApp } from './helpers/app.js';

async function openSizer(t, options = {}) {
  const app = await openApp({ server: () => accepted(), ...options });
  t.after(app.close);
  app.window.eval("navigateTo('generator-sizing')");
  return app;
}
const size = (app, input) => app.window.eval(`sizeGenerator(${JSON.stringify(input)})`);

test('sizing follows the rules already in the app', async (t) => {
  const app = await openSizer(t);
  // [home size, picked watts, coverage] -> [watts, kW needed, suggested model]
  for (const [sqft, watts, coverage, load, kw, model] of [
    [2000, [], 'managed', 1000, 1, '7kW Guardian'],
    [2000, [3500, 800], 'managed', 5300, 6, '7kW Guardian'],
    [2000, [3500, 800], 'essential', 3975, 4, '7kW Guardian'],
    [2000, [3500, 800, 5000], 'full', 12875, 13, '14kW Guardian'],
    [0, [7000], 'managed', 7000, 7, '7kW Guardian'],
    [0, [7001], 'managed', 7001, 8, '10kW Guardian'],
    [0, [24000], 'managed', 24000, 24, '24kW Guardian']
  ]) {
    const result = size(app, { sqft, watts, coverage });
    assert.deepEqual([result.watts, result.requiredKW, result.recommended.model], [load, kw, model]);
  }
});

test('a load bigger than the largest unit is never given a unit', async (t) => {
  const app = await openSizer(t);
  const result = size(app, { sqft: 0, watts: [24001], coverage: 'managed' });
  assert.equal(result.recommended, null);
  assert.equal(result.exceedsTool, true);

  for (const box of app.window.document.querySelectorAll('.circuit-grid input')) box.click();
  app.click('#calculate-btn');
  assert.match(app.text('#sizing-results'), /larger than this tool covers/i);
  assert.equal(app.shown('#recommended-gen'), false);
  assert.equal(app.shown('.package-breakdown'), false);
  app.type('#gen-name', 'Test Customer');
  app.type('#gen-phone', '7205550123');
  app.click('#gen-submit');
  await app.until(() => app.screen() === 'success');
  assert.equal(app.requests[0].body.exceedsTool, true);
  assert.equal(app.requests[0].body.recommended, null);
});

test('every result says a licensed electrician must confirm it, and what is not counted', async (t) => {
  const app = await openSizer(t);
  app.click('[data-sqft="3000"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-estimate-note'), true);
  const note = app.text('#sizing-estimate-note');
  assert.match(note, /estimate/i);
  assert.match(note, /licensed electrician must confirm/i);
  assert.equal(app.shown('#sizing-lights-only'), true);
  for (const missing of ['altitude', 'gas', 'start']) assert.match(note, new RegExp(missing, 'i'));
  app.click('[data-label="EV Charger"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-lights-only'), false);
});

test('nothing picked asks for a choice instead of guessing', async (t) => {
  const app = await openSizer(t);
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-results'), false);
  assert.match(app.text('#screen-generator-sizing'), /choose your home size or at least one item/i);
});

test('changing an answer hides the old result so it cannot be sent', async (t) => {
  const app = await openSizer(t);
  app.click('[data-sqft="3000"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-results'), true);
  app.click('[data-label="EV Charger"]');
  assert.equal(app.shown('#sizing-results'), false);
});
