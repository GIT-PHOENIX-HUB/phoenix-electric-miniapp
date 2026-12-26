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

test('sizing gives the load and a unit with room to spare', async (t) => {
  const app = await openSizer(t);
  // [home size, picked watts, coverage] -> [watts, kW needed, suggested model]
  for (const [sqft, watts, coverage, load, kw, model] of [
    [2000, [3500, 800], 'managed', 5300, 14, '14kW Guardian'],
    [2000, [3500, 800], 'essential', 5300, 14, '14kW Guardian'],
    [5000, [800], 'managed', 7500, 14, '14kW Guardian'],
    [2000, [3500, 800, 5000], 'full', 12875, 18, '20kW Guardian'],
    [0, [7999], 'managed', 7999, 14, '14kW Guardian'],
    [0, [8000], 'managed', 8000, 18, '20kW Guardian'],
    [0, [14000], 'managed', 14000, 22, '22kW Guardian']
  ]) {
    const result = size(app, { sqft, watts, coverage });
    assert.deepEqual([result.watts, result.requiredKW, result.recommended.model], [load, kw, model]);
  }
  assert.equal(size(app, { sqft: 0, watts: [22000], coverage: 'managed' }).recommended, null);
});

test('no mix of items, home size and coverage ever gets a unit too small for what was picked', async (t) => {
  const app = await openSizer(t);
  const checked = app.window.eval(`(() => {
    const items = [...document.querySelectorAll('.circuit-grid input')].map((box) => Number(box.value));
    let count = 0;
    const wrong = [];
    for (let mix = 1; mix < 2 ** items.length; mix += 1) {
      const watts = items.filter((_, index) => mix & (1 << index));
      const picked = watts.reduce((sum, value) => sum + value, 0);
      if (picked > 26000) continue;
      for (const coverage of ['essential', 'managed', 'full']) for (const sqft of [0, 5000]) {
        const { recommended, watts: load } = sizeGenerator({ sqft, watts, coverage });
        count += 1;
        if (load < picked || (recommended && recommended.kw * 1000 < picked)) wrong.push([mix, coverage, sqft]);
      }
    }
    return { count, wrong: wrong.slice(0, 3) };
  })()`);
  assert.ok(checked.count > 500000, String(checked.count));
  assert.equal(checked.wrong.length, 0);
});

test('Essentials Only with heat and a water heater gets a unit that can run both', async (t) => {
  const app = await openSizer(t);
  app.click('[data-label="Electric Furnace/Heat"]');
  app.click('[data-label="Electric Water Heater"]');
  app.click('[data-coverage="essential"]');
  app.click('#calculate-btn');
  assert.match(app.text('#load-summary'), /9\.0 kW/);
  assert.match(app.text('#recommended-gen'), /20kW Guardian/);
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
  app.click('[data-label="EV Charger"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-estimate-note'), true);
  const note = app.text('#sizing-estimate-note');
  assert.match(note, /estimate/i);
  assert.match(note, /licensed electrician must confirm/i);
  for (const missing of ['altitude', 'gas', 'start']) assert.match(note, new RegExp(missing, 'i'));
});

test('no model or price is ever shown until an item is picked', async (t) => {
  const app = await openSizer(t);
  assert.equal(size(app, { sqft: 5000, watts: [], coverage: 'full' }), null);
  for (const sqft of ['', '1500', '3000', '5000']) {
    for (const coverage of ['essential', 'managed', 'full']) {
      if (sqft) app.click(`[data-sqft="${sqft}"]`);
      app.click(`[data-coverage="${coverage}"]`);
      app.click('#calculate-btn');
      assert.equal(app.shown('#sizing-results'), false);
      assert.match(app.text('#sizing-calc-group'), /pick at least one item/i);
      assert.doesNotMatch(app.text('#screen-generator-sizing'), /\$\d|\dkW Guardian/);
    }
  }
});

test('changing an answer hides the old result so it cannot be sent', async (t) => {
  const app = await openSizer(t);
  app.click('[data-label="Refrigerator"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-results'), true);
  app.click('[data-label="EV Charger"]');
  assert.equal(app.shown('#sizing-results'), false);
});
