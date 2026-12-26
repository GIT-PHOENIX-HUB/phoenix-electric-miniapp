import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { accepted, openApp } from './helpers/app.js';

// The one setting for how close to a unit's rating a load may come.
const ROOM = Number(/const ROOM_BELOW_RATING = ([\d.]+);/.exec(readFileSync(new URL('../miniapp/sizing.js', import.meta.url), 'utf8'))[1]);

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
  for (const [homeSize, watts, coverage, load, kw, model] of [
    ['1500_2500', [3500, 800], 'managed', 5550, 14, '14kW Guardian'],
    ['1500_2500', [3500, 800], 'essential', 5550, 14, '14kW Guardian'],
    ['3500_4500', [800], 'managed', 6750, 14, '14kW Guardian'],
    ['1500_2500', [3500, 800, 5000], 'full', 13188, 18, '20kW Guardian'],
    ['under_1500', [7249], 'managed', 7999, 14, '14kW Guardian'],
    ['under_1500', [7250], 'managed', 8000, 18, '20kW Guardian'],
    ['under_1500', [13250], 'managed', 14000, 22, '22kW Guardian']
  ]) {
    const result = size(app, { homeSize, watts, coverage });
    assert.deepEqual([result.watts, result.requiredKW, result.recommended.model], [load, kw, model]);
  }
  assert.equal(size(app, { homeSize: 'under_1500', watts: [21250], coverage: 'managed' }).recommended, null);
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
      for (const coverage of ['essential', 'managed', 'full']) for (const homeSize of ['under_1500', '3500_4500']) {
        const { recommended, watts: load } = sizeGenerator({ homeSize, watts, coverage });
        count += 1;
        if (load < picked || (recommended && recommended.kw * 1000 < picked)) wrong.push([mix, coverage, homeSize]);
      }
    }
    return { count, wrong: wrong.slice(0, 3) };
  })()`);
  assert.ok(checked.count > 500000, String(checked.count));
  assert.equal(checked.wrong.length, 0);
});

test('heat and a water heater get a unit that can run both', async (t) => {
  const app = await openSizer(t);
  app.click('[data-size="under_1500"]');
  app.click('[data-label="Electric Furnace/Heat"]');
  app.click('[data-label="Electric Water Heater"]');
  app.click('[data-coverage="managed"]');
  app.click('#calculate-btn');
  assert.match(app.text('#load-summary'), /9\.8 kW/);
  assert.match(app.text('#recommended-gen'), /20kW Guardian/);
});

test('a load bigger than the largest unit is never given a unit', async (t) => {
  const app = await openSizer(t);
  const result = size(app, { homeSize: 'under_1500', watts: [24001], coverage: 'managed' });
  assert.equal(result.recommended, null);
  assert.equal(result.exceedsTool, true);

  app.click('[data-size="under_1500"]');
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
  app.click('[data-size="under_1500"]');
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
  assert.equal(size(app, { homeSize: '3500_4500', watts: [], coverage: 'full' }), null);
  for (const homeSize of ['', 'under_1500', '2500_3500', '3500_4500', 'over_4500', 'unknown']) {
    for (const coverage of ['managed', 'full']) {
      if (homeSize) app.click(`[data-size="${homeSize}"]`);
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
  app.click('[data-size="under_1500"]');
  app.click('[data-label="Refrigerator"]');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-results'), true);
  app.click('[data-size="3500_4500"]');
  assert.equal(app.shown('#sizing-results'), false);
  app.click('#calculate-btn');
  app.click('[data-label="EV Charger"]');
  assert.equal(app.shown('#sizing-results'), false);
});

const pickItems = (app, ...labels) => { for (const label of labels) app.click(`[data-label="${label}"]`); };

test('a home size is required: without one there is no size, model or price', async (t) => {
  const app = await openSizer(t);
  assert.equal(size(app, { watts: [800], coverage: 'managed' }), null);
  pickItems(app, 'Central AC (5-ton)', 'Electric Furnace/Heat', 'Electric Range', 'Electric Dryer', 'Kitchen Essentials');
  app.click('#calculate-btn');
  assert.equal(app.shown('#sizing-results'), false);
  assert.match(app.text('#sizing-size-group'), /choose your home size.*I don't know/i);
  assert.doesNotMatch(app.text('#screen-generator-sizing'), /\$\d|\dkW Guardian/);
  app.click('[data-size="1500_2500"]');
  assert.doesNotMatch(app.text('#sizing-size-group'), /Please choose/, 'the message goes away');
});

test('each button counts the top of its range', async (t) => {
  const app = await openSizer(t);
  const buttons = [...app.window.document.querySelectorAll('.size-btn')].map((button) => [button.dataset.size, button.textContent.trim()]);
  assert.deepEqual(buttons, [
    ['under_1500', 'Under 1,500'], ['1500_2500', '1,500 – 2,500'], ['2500_3500', '2,500 – 3,500'],
    ['3500_4500', '3,500 – 4,500'], ['over_4500', 'Over 4,500'], ['unknown', "I don't know"]
  ]);
  for (const [homeSize, sqft] of [['under_1500', 1500], ['1500_2500', 2500], ['2500_3500', 3500], ['3500_4500', 4500], ['unknown', 4500]]) {
    assert.equal(size(app, { homeSize, watts: [1], coverage: 'managed' }).sqft, sqft);
    assert.equal(size(app, { homeSize, watts: [1], coverage: 'managed' }).watts, sqft * 1.5);
  }
});

test('"I don\'t know" counts the largest size, says so, and tells staff', async (t) => {
  const app = await openSizer(t);
  pickItems(app, 'Central AC (5-ton)', 'Electric Furnace/Heat', 'Electric Range', 'Electric Dryer', 'Kitchen Essentials');
  app.click('[data-size="unknown"]');
  app.click('#calculate-btn');
  assert.match(app.text('#load-summary'), /not sure of your home's size.*4,500 sq ft.*bigger.*electrician must size it/i);
  assert.match(app.text('#sizing-results'), /larger than this tool covers/i, 'the review got a 22kW here');
  app.type('#gen-phone', '7204417499');
  app.click('#gen-submit');
  await app.until(() => app.screen() === 'success');
  assert.deepEqual([app.requests[0].body.homeSize, app.requests[0].body.sqft], ['unknown', 4500]);
});

test('a home over 4,500 sq ft goes to an electrician: no model, no price, and the office sees why', async (t) => {
  const app = await openSizer(t);
  pickItems(app, 'Refrigerator');
  app.click('[data-size="over_4500"]');
  for (const coverage of ['managed', 'full']) {
    app.click(`[data-coverage="${coverage}"]`);
    app.click('#calculate-btn');
    assert.match(app.text('#sizing-too-big'), /electrician needs to size.*over 4,500 sq ft/i);
    for (const hidden of ['#recommended-gen', '#alt-gen', '#package-breakdown']) assert.equal(app.shown(hidden), false);
    assert.doesNotMatch(app.text('#screen-generator-sizing'), /\$\d|\dkW Guardian/);
  }
  app.type('#gen-phone', '7204417499');
  app.click('#gen-submit');
  await app.until(() => app.screen() === 'success');
  const { body } = app.requests[0];
  assert.deepEqual([body.homeSize, body.recommended, body.exceedsTool, body.estimatedTotal], ['over_4500', null, true, null]);
  assert.ok(body.sqft > 4500);
  assert.match(app.text('#success-message'), /licensed electrician needs to size/);
});

test('no home gets a smaller unit than its own rule allows, for any size up to 4,500 sq ft', async (t) => {
  const app = await openSizer(t);
  const top = { under_1500: 1500, '1500_2500': 2500, '2500_3500': 3500, '3500_4500': 4500 };
  for (const [homeSize, sqft] of Object.entries(top)) for (const watts of [400, 5000, 9000, 13000, 17000]) {
    const { recommended, watts: load } = size(app, { homeSize, watts: [watts], coverage: 'managed' });
    assert.ok(load >= sqft * 1.5 && load >= watts + sqft * 0.5);
    if (recommended) assert.ok(recommended.kw * 1000 >= load);
  }
});

test('a load close to what the nearest unit is rated for goes to an electrician: no model, no price', async (t) => {
  const app = await openSizer(t);
  const room = ROOM;
  assert.ok(room > 0 && room < 1);
  // The 22 kW unit is the nearest for 14 to 22 kW. With the room left unused it is named up to 17.6 kW.
  const named = size(app, { homeSize: 'under_1500', watts: [22000 * (1 - room) - 750], coverage: 'managed' });
  assert.equal(named.recommended.model, '22kW Guardian');
  assert.equal(named.closeToRating, false);
  const close = size(app, { homeSize: 'under_1500', watts: [22000 * (1 - room) - 749], coverage: 'managed' });
  assert.deepEqual([close.recommended, close.alternative, close.exceedsTool, close.closeToRating], [null, null, true, true]);

  // The review's case: a load of 21,999 W used to get a 22 kW unit and a price.
  const review = size(app, { homeSize: 'under_1500', watts: [21249], coverage: 'managed' });
  assert.equal(review.watts, 21999);
  assert.equal(review.recommended, null);

  app.click('[data-size="under_1500"]');
  for (const label of ['Central AC (5-ton)', 'Electric Furnace/Heat', 'Electric Range', 'Electric Water Heater']) app.click(`[data-label="${label}"]`);
  app.click('#calculate-btn');
  assert.match(app.text('#load-summary'), /19\.8 kW/);
  assert.match(app.text('#sizing-too-big'), /electrician needs to size this one/i);
  assert.match(app.text('#sizing-too-big'), /altitude, fuel and motor starting are not counted/);
  for (const hidden of ['#recommended-gen', '#alt-gen', '#package-breakdown']) assert.equal(app.shown(hidden), false, hidden);
  assert.doesNotMatch(app.text('#sizing-results'), /\$\d/);
});

test('no unit the app names is ever loaded past its rating less the room, for any mix', async (t) => {
  const app = await openSizer(t);
  const worst = app.window.eval(`(() => {
    const items = [...document.querySelectorAll('.circuit-grid input')].map((box) => Number(box.value));
    let worst = 0;
    for (let mix = 1; mix < 2 ** items.length; mix += 1) {
      const watts = items.filter((_, index) => mix & (1 << index));
      for (const coverage of ['managed', 'full']) for (const homeSize of ['under_1500', '2500_3500', 'unknown']) {
        const { recommended, watts: load } = sizeGenerator({ homeSize, watts, coverage });
        if (recommended) worst = Math.max(worst, load / (recommended.kw * 1000));
      }
    }
    return worst;
  })()`);
  assert.ok(worst <= 1 - ROOM, String(worst));
});

test('the wording does not promise a whole home, and says what is not counted and who confirms', async (t) => {
  const app = await openSizer(t);
  const screen = app.text('#screen-generator-sizing');
  assert.doesNotMatch(screen, /Full Whole Home|Managed Whole Home|Essentials Only/i);
  assert.match(screen, /not a whole-home size/i);
  assert.deepEqual([...app.window.document.querySelectorAll('[data-coverage]')].map((button) => button.textContent.trim()),
    ['The items I picked', 'The items I picked, plus 25% room'], 'two choices that give different answers');
  app.click('[data-size="under_1500"]');
  app.click('[data-label="Refrigerator"]');
  app.click('[data-coverage="full"]');
  app.click('#calculate-btn');
  const note = app.text('#sizing-estimate-note');
  for (const part of [/licensed electrician must confirm the size/i, /altitude/, /natural gas or propane/, /motors need to start/, /always applies in Colorado/, /not a whole-home size/]) assert.match(note, part);
  assert.match(app.text('#load-summary'), /Counted: The items I picked, plus 25% room/);
  assert.match(app.text('#recommended-gen'), /items you picked only\. An electrician confirms the size/);
});
