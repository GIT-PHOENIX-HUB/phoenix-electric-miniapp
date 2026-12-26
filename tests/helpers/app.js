/**
 * Opens the real index.html with the real scripts in a simulated browser.
 * Telegram and the server are stand-ins; nothing leaves this process.
 */
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const DIR = new URL('../../miniapp/', import.meta.url);
const read = (file) => readFileSync(new URL(file, DIR), 'utf8');
const LOCAL_SCRIPTS = /<script src="(?!https?:)([^"]+)"><\/script>/g;

export function standInTelegram(overrides = {}) {
  const calls = { sendData: [], backHandlers: [], back: 'hidden' };
  const tg = {
    initData: 'stand-in-signed-data',
    initDataUnsafe: { user: { id: 1001, first_name: 'Test', last_name: 'Customer' } },
    platform: 'ios',
    colorScheme: 'dark',
    ready() {},
    expand() {},
    onEvent() {},
    sendData(data) { calls.sendData.push(data); },
    BackButton: {
      show() { calls.back = 'shown'; },
      hide() { calls.back = 'hidden'; },
      onClick(handler) { calls.backHandlers.push(handler); }
    },
    ...overrides
  };
  return { tg, calls };
}

/**
 * `server(path, body, init)` returns { status, body }, or throws to act as a
 * dead connection. Waits inside the app run `speed` times faster than real time.
 * `without` names a script that did not load.
 * Use 1 when the server is a real one that needs real time to answer.
 */
export async function openApp({ telegram = {}, noTelegram = false, without = '', speed = 100, server, url = 'https://app.example/miniapp/' } = {}) {
  const requests = [];
  const errors = [];
  const { tg, calls } = standInTelegram(telegram);
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => errors.push(error));
  const html = read('index.html');
  const scripts = [...html.matchAll(LOCAL_SCRIPTS)].map((match) => match[1]).filter((file) => file !== without);
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  if (!noTelegram) window.Telegram = { WebApp: tg };
  window.TextEncoder = TextEncoder; // every phone has it; the simulated browser does not
  window.scrollTo = () => {};
  window.Element.prototype.scrollIntoView = () => {};
  const realSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms = 0, ...args) => realSetTimeout(fn, ms / speed, ...args);
  window.fetch = async (target, init) => {
    const path = new URL(target).pathname;
    const body = JSON.parse(init.body);
    requests.push({ path, body, headers: init.headers, url: target });
    const answer = await new Promise((resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        reject(new window.DOMException('aborted', 'AbortError'));
      });
      Promise.resolve().then(() => server(path, body, init)).then(resolve, reject);
    });
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: async () => {
        if (typeof answer.body === 'string') throw new SyntaxError('not JSON');
        return answer.body;
      }
    };
  };
  // Inline onclick="" needs real page scripts, so wire those up by hand.
  window.eval(scripts.map(read).join('\n;\n'));
  for (const node of window.document.querySelectorAll('[onclick]')) {
    const code = node.getAttribute('onclick');
    node.addEventListener('click', () => {
      window.__clicked = node;
      window.eval(`(function () { ${code} }).call(window.__clicked)`);
    });
  }
  if (window.document.readyState !== 'complete') {
    await new Promise((resolve) => window.addEventListener('load', resolve));
  }

  const $ = (selector) => {
    const node = window.document.querySelector(selector);
    if (!node) throw new Error(`nothing on the page matches ${selector}`);
    return node;
  };
  const visibleScreen = () => $('.screen.active').id.replace('screen-', '');
  return {
    window,
    requests,
    errors,
    calls,
    $,
    screen: visibleScreen,
    click: (selector) => $(selector).click(),
    type: (selector, value) => {
      $(selector).value = value;
      $(selector).dispatchEvent(new window.Event('input', { bubbles: true }));
    },
    text: (selector) => $(selector).textContent.replace(/\s+/g, ' ').trim(),
    shown: (selector) => {
      for (let node = window.document.querySelector(selector); node; node = node.parentElement) {
        if (node.hidden || node.style.display === 'none') return false;
        if (node.classList.contains('screen') && !node.classList.contains('active')) return false;
      }
      return Boolean(window.document.querySelector(selector));
    },
    until: async (check, what = 'condition', limitMs = 3000) => {
      const deadline = Date.now() + limitMs;
      while (!check()) {
        if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    },
    close: () => window.close()
  };
}

export const accepted = (receipt = 'R-1') => ({
  status: 200,
  body: { success: true, data: { received: true, receipt: { receipt_id: receipt } } }
});

/** What the bot answers when it saved the request itself. */
export const savedOnBot = ({ alerted = true, saved = true, reference = 'PE-TEST2345' } = {}) => ({
  status: saved && alerted ? 200 : 503,
  body: { success: saved && alerted, data: { received: false, saved, alerted, ...(saved && { reference }) } }
});

export const fill = {
  service(app) {
    app.click('[data-cat="panels"]');
    app.click('[data-urgency="this_week"]');
    app.click('[data-prop="commercial"]');
    app.type('#service-name', 'Test Customer');
    app.type('#service-phone', '(720) 555-0123');
    app.type('#service-address', '100 Example St, Denver');
    app.type('#service-notes', 'Panel hums at night');
  },
  generator(app) {
    app.click('[data-size="1500_2500"]');
    app.click('[data-label="Central AC (3-ton)"]');
    app.click('[data-label="Refrigerator"]');
    app.click('#calculate-btn');
    app.type('#gen-name', 'Test Customer');
    app.type('#gen-phone', '(720) 555-0123');
  },
  maintenance(app) {
    app.click('[data-service="annual"]');
    app.type('#maint-name', 'Test Customer');
    app.type('#maint-phone', '(720) 555-0123');
    app.type('#maint-model', 'Guardian 22kW');
    app.type('#maint-address', '100 Example St, Denver');
    app.type('#maint-date', '2030-06-03');
    app.type('#maint-time', 'morning');
    app.type('#maint-notes', 'Gate code needed, please call first');
  }
};
