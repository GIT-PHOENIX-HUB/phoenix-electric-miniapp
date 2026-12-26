/**
 * Opens the app in a real phone-sized browser. Needs Playwright with Chromium,
 * which is not a dependency of this repo. Run with `npm run test:layout`.
 * Pictures go to tests/layout/screenshots (not committed).
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = new URL('../../miniapp/', import.meta.url);
const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

let server;
let browser;
let base;
before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createServer((req, res) => {
    const file = req.url.split('?')[0].slice(1) || 'index.html';
    try {
      const body = readFileSync(new URL(file, APP));
      res.writeHead(200, { 'Content-Type': TYPES[file.split('.').at(-1)] });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

async function openPhone(t, { width, height, theme = 'dark', insets = 0 }) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce'
  });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://telegram.org/**', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.Telegram = { WebApp: {
      initData: 'stand-in', initDataUnsafe: {}, platform: 'ios', colorScheme: '${theme}',
      ready() {}, expand() {}, onEvent() {}, BackButton: { show() {}, hide() {}, onClick() {} } } };
      document.documentElement.style.setProperty('--tg-safe-area-inset-top', '${insets}px');
      document.documentElement.style.setProperty('--tg-safe-area-inset-bottom', '${insets}px');`
  }));
  await page.route('**/api/miniapp/**', (route) => route.fulfill({ status: 502, json: { success: false } }));
  await page.goto(base);
  return { page, errors };
}

const SCREENS = ['home', 'service-request', 'generator-sizing', 'maintenance', 'chat', 'about'];

for (const phone of [
  { name: 'small', width: 320, height: 568 },
  { name: 'common', width: 390, height: 844, insets: 40 },
  { name: 'light', width: 390, height: 844, theme: 'light' }
]) {
  test(`${phone.name} phone: nothing is cut off and buttons are big enough to tap`, async (t) => {
    const { page, errors } = await openPhone(t, phone);
    for (const screen of SCREENS) {
      await page.evaluate((id) => {
        navigateTo(id);
        if (id === 'generator-sizing') { document.querySelector('[data-size="unknown"]').click(); document.querySelector('[data-label="Refrigerator"]').click(); calculateGenerator(); }
        if (id === 'maintenance') document.querySelector('[data-service="annual"]').click();
        if (id === 'service-request') {
          document.querySelector('[data-urgency="emergency"]').click();
          submitServiceRequest();
        }
        window.scrollTo(0, 0);
      }, screen);
      await page.screenshot({ path: `${SHOTS}${phone.name}-${screen}.png`, fullPage: true });
      const found = await page.evaluate(() => {
        const active = document.querySelector('.screen.active');
        const visible = [...active.querySelectorAll('button, input:not([type=checkbox]), select, textarea, .circuit-item, .call-link')]
          .filter((node) => node.getClientRects().length > 0);
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          outside: visible.filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1).map((n) => n.outerHTML.slice(0, 80)),
          small: visible.filter((n) => n.getBoundingClientRect().height < 43.5).map((n) => n.outerHTML.slice(0, 80)),
          zooms: visible.filter((n) => n.matches('input, select, textarea') && parseFloat(getComputedStyle(n).fontSize) < 16).map((n) => n.id)
        };
      });
      assert.deepEqual(found, { overflow: 0, outside: [], small: [], zooms: [] }, screen);
    }
    assert.deepEqual(errors, []);
  });

  test(`${phone.name} phone: the chat box stays on screen, also with the keyboard open`, async (t) => {
    const { page } = await openPhone(t, phone);
    await page.evaluate(() => navigateTo('chat'));
    for (const height of [phone.height, 330]) {
      await page.evaluate((px) => document.documentElement.style.setProperty('--tg-viewport-height', `${px}px`), height);
      const box = await page.locator('#chat-input').boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height, `${JSON.stringify(box)} in ${height}`);
    }
  });
}

test('a failed send shows the retry button in view', async (t) => {
  const { page } = await openPhone(t, { width: 390, height: 844 });
  await page.evaluate(() => navigateTo('service-request'));
  await page.click('[data-cat="lighting"]');
  await page.fill('#service-name', 'Test Customer');
  await page.fill('#service-phone', '7205550123');
  await page.click('#service-submit');
  await page.waitForSelector('#screen-service-request .retry-btn', { timeout: 15000 });
  await page.screenshot({ path: `${SHOTS}failed-send.png` });
  const box = await page.locator('#screen-service-request .retry-btn').boundingBox();
  assert.ok(box.y + box.height <= 844, JSON.stringify(box));
});
