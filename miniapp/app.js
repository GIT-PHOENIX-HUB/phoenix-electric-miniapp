/* =============================================
   PHOENIX ELECTRIC — TELEGRAM MINI APP ENGINE
   app.js — The Brain
   ============================================= */

const PHONE = '(720) 955-0284';
const PHONE_LINK = 'tel:+17209550284';

// ── Initialize Telegram WebApp ──
// Outside Telegram, or if Telegram's script did not load, the screens still work
// and submitting explains how to reach us.
const tg = window.Telegram?.WebApp || {
  initData: '',
  initDataUnsafe: {},
  platform: 'unknown',
  colorScheme: 'dark',
  ready() {},
  expand() {},
  onEvent() {},
  BackButton: { show() {}, hide() {}, onClick() {} }
};
tg.ready();
tg.expand();

function applyTheme() {
  document.body.classList.toggle('tg-theme-light', tg.colorScheme === 'light');
}
applyTheme();
tg.onEvent('themeChanged', applyTheme);

const MAINT_SERVICES = {
  annual:   { name: 'Annual Maintenance Service', price: '$253.62', code: 'GEN_MAINT' },
  battery:  { name: 'Battery Replacement', price: '$167.29', code: 'GEN_BATT' },
  wifi:     { name: 'WiFi Module Installation', price: '$303.21', code: 'GEN_WIFI' },
  'load-shed': { name: 'Load Shedding Module', price: '$684.82', code: 'GEN_LOAD_SHED' },
  warranty: { name: 'Extended Warranty Processing', price: '$105.00', code: 'GEN_WARRANTY_EXT' },
  repair:   { name: 'Repair / Troubleshooting', price: 'Quote required', code: 'GEN_REPAIR' }
};

// ── State ──
const state = {
  category: null,
  urgency: null,
  property: null,
  sqft: null,
  coverage: 'managed',
  selectedMaint: null,
  location: null,
  genResult: null
};

const byId = (id) => document.getElementById(id);
const inputValue = (id) => byId(id).value.trim();

function buzz(kind, detail) {
  tg.HapticFeedback?.[kind]?.(detail);
}

// ── Navigation ──
const START_SCREENS = {
  service: 'service-request',
  generator: 'generator-sizing',
  generac: 'generator-sizing',
  maintenance: 'maintenance',
  maint: 'maintenance',
  question: 'chat'
};

// A t.me link puts the choice in the Telegram data; a bot button puts it in the address.
function startScreen() {
  const params = new URLSearchParams(window.location.search);
  const choice = tg.initDataUnsafe?.start_param
    || params.get('startapp')
    || params.get('tgWebAppStartParam')
    || '';
  return Object.hasOwn(START_SCREENS, choice) ? START_SCREENS[choice] : null;
}

function navigateTo(screenId) {
  const target = byId('screen-' + screenId);
  if (!target) return;
  document.querySelectorAll('.screen').forEach((screen) => screen.classList.remove('active'));
  target.classList.add('active');
  window.scrollTo(0, 0);
  if (screenId === 'home') tg.BackButton.hide();
  else tg.BackButton.show();
  buzz('impactOccurred', 'light');
}

// ── Choice buttons ──
function pick(btn, groupSelector) {
  btn.closest(groupSelector).querySelectorAll('button').forEach((other) => {
    other.classList.toggle('selected', other === btn);
    other.setAttribute('aria-pressed', String(other === btn));
  });
  setError(btn.closest('.form-group'), '');
  buzz('selectionChanged');
}

function selectCategory(btn) {
  pick(btn, '.category-grid');
  state.category = btn.dataset.cat;
}

function selectUrgency(btn) {
  pick(btn, '.urgency-row');
  state.urgency = btn.dataset.urgency;
  byId('emergency-note').hidden = state.urgency !== 'emergency';
}

function selectProperty(btn) {
  pick(btn, '.urgency-row');
  state.property = btn.dataset.prop;
}

function shareLocation() {
  const note = byId('location-note');
  const manual = 'We could not get your location. Please type your address instead.';
  const manager = tg.LocationManager;
  if (!manager) {
    note.textContent = 'Location sharing needs Telegram on a phone. Please type your address instead.';
    return;
  }
  manager.init(() => {
    if (!manager.isLocationAvailable) {
      note.textContent = manual;
      return;
    }
    manager.getLocation((loc) => {
      if (!loc) {
        note.textContent = manual;
        return;
      }
      state.location = { lat: loc.latitude, lng: loc.longitude };
      note.textContent = '✓ Location added to your request.';
      buzz('notificationOccurred', 'success');
    });
  });
}

// ── Field errors ──
// `target` is an input, or the .form-group around a set of buttons.
function setError(target, message) {
  if (!target) return;
  const group = target.closest('.form-group');
  let error = group.querySelector('.field-error');
  if (!error) {
    error = document.createElement('p');
    error.className = 'field-error';
    error.id = 'error-' + (target.id || group.id);
    group.appendChild(error);
  }
  error.textContent = message;
  // A group has no field of its own, so its first button carries the message.
  const control = target === group ? group.querySelector('button') : target;
  if (message) control.setAttribute('aria-describedby', error.id);
  else control.removeAttribute('aria-describedby');
  if (target === group) return;
  if (message) target.setAttribute('aria-invalid', 'true');
  else target.removeAttribute('aria-invalid');
}

/** Show each problem beside its field. Returns true when there are none. */
function showErrors(fields, problems) {
  let first = null;
  for (const [name, id] of Object.entries(fields)) {
    setError(byId(id), problems[name] || '');
    if (problems[name] && !first) first = byId(id);
  }
  if (!first) return true;
  (first.matches('input, textarea, select') ? first : first.querySelector('button'))?.focus();
  first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  buzz('notificationOccurred', 'error');
  return false;
}

// Same rule as the bot: ten US digits, optionally led by 1.
function isUsPhone(value) {
  return /^\+?[\d\s().-]+$/.test(value)
    && /^1?[2-9]\d{2}[2-9]\d{6}$/.test(value.replace(/\D/g, ''));
}

function contactProblems(data) {
  const problems = {};
  if (!data.name) problems.name = 'Please enter your name.';
  if (!isUsPhone(data.phone)) problems.phone = 'Please enter a 10-digit phone number.';
  return problems;
}

// The app can fill notes in from a chat, which the box's own limit does not stop.
function notesProblem(id) {
  const extra = byId(id).value.trim().length - byId(id).maxLength;
  return extra > 0 ? `This is ${extra} characters too long. Please shorten it.` : '';
}

// ── Service Request Form ──
const SERVICE_FIELDS = {
  category: 'service-category-group',
  urgency: 'service-urgency-group',
  property: 'service-property-group',
  notes: 'service-notes',
  name: 'service-name',
  phone: 'service-phone',
  address: 'service-address'
};

function submitServiceRequest() {
  const data = {
    type: 'service_request',
    category: state.category,
    urgency: state.urgency || 'flexible',
    property: state.property || 'residential',
    name: inputValue('service-name'),
    phone: inputValue('service-phone'),
    address: inputValue('service-address'),
    notes: inputValue('service-notes'),
    location: state.location
  };
  const problems = contactProblems(data);
  if (notesProblem('service-notes')) problems.notes = notesProblem('service-notes');
  if (!data.category) problems.category = 'Please choose what you need.';
  if (!showErrors(SERVICE_FIELDS, problems)) return;

  sendRequest({
    data,
    button: byId('service-submit'),
    fields: SERVICE_FIELDS,
    success: data.urgency === 'emergency'
      ? `We have your request. For an emergency, please also call us now at ${PHONE}.`
      : 'We have your request. Phoenix Electric will contact you to follow up.'
  });
}

// ── Generator Sizing ──
function clearSizing() {
  state.genResult = null;
  byId('sizing-results').style.display = 'none';
  setError(byId('sizing-calc-group'), '');
}

function selectSize(btn) {
  pick(btn, '.size-options');
  state.sqft = parseInt(btn.dataset.sqft, 10);
  clearSizing();
}

function selectCoverage(btn) {
  pick(btn, '.urgency-row');
  state.coverage = btn.dataset.coverage;
  clearSizing();
}

const money = (amount) => '$' + amount.toLocaleString(undefined, { minimumFractionDigits: 2 });

function packageRow(label, amount) {
  return `
    <div class="pkg-item">
      <span class="pkg-label">${label}</span>
      <span class="pkg-cost">${money(amount)}</span>
    </div>`;
}

function calculateGenerator() {
  const checked = [...document.querySelectorAll('.circuit-grid input:checked')];
  if (checked.length === 0 && !state.sqft) {
    clearSizing();
    showErrors({ calc: 'sizing-calc-group' }, {
      calc: 'Please choose your home size or at least one item to keep on.'
    });
    return;
  }
  const circuits = checked.map((box) => box.dataset.label);
  const result = sizeGenerator({
    sqft: state.sqft || 0,
    watts: checked.map((box) => parseInt(box.value, 10)),
    coverage: state.coverage
  });
  const { recommended, alternative } = result;

  byId('load-summary').innerHTML =
    `Estimated load: <strong>${(result.watts / 1000).toFixed(1)} kW</strong> (${result.watts.toLocaleString()}W)<br>` +
    `Items picked: ${circuits.length > 0 ? circuits.join(', ') : 'Based on home size'}<br>` +
    `Coverage: ${COVERAGE[state.coverage].name}`;

  byId('sizing-lights-only').hidden = circuits.length > 0;
  byId('sizing-too-big').style.display = result.exceedsTool ? 'block' : 'none';
  for (const id of ['recommended-gen', 'alt-gen', 'package-breakdown']) {
    byId(id).style.display = result.exceedsTool ? 'none' : 'block';
  }

  if (!result.exceedsTool) {
    byId('recommended-gen').innerHTML = `
      <div class="gen-badge">★ Suggested size</div>
      <div class="gen-model">Generac ${recommended.model}</div>
      <div class="gen-detail">${recommended.kw} kW — Powers ${recommended.kw >= 20 ? 'large homes, dual HVAC, pools' : recommended.kw >= 14 ? 'average to large homes with A/C' : 'essential circuits and select appliances'}</div>
      <div class="gen-detail">${recommended.labor} hours typical install time</div>
      <div class="gen-price">${money(recommended.list)} <small>generator unit</small></div>`;

    const bigger = alternative.kw > recommended.kw;
    byId('alt-gen').innerHTML = `
      <div class="gen-badge">${bigger ? '↑ Next Size Up' : '↓ Smaller Option'}</div>
      <div class="gen-model">Generac ${alternative.model}</div>
      <div class="gen-detail">${alternative.kw} kW — ${bigger ? 'Extra headroom for future additions' : 'Costs less, but may not run everything you picked'}</div>
      <div class="gen-price">${money(alternative.list)} <small>generator unit</small></div>`;

    byId('package-items').innerHTML = packageRow(`Generac ${recommended.model}`, recommended.list)
      + INSTALL_PACKAGE.map((item) => packageRow(item.name, item.list)).join('');
    const total = INSTALL_PACKAGE.reduce((sum, item) => sum + item.list, recommended.list);
    byId('package-total').innerHTML = `
      <span class="total-label">Estimated Total</span>
      <span class="total-amount">${money(total)}</span>`;
  }

  state.genResult = { ...result, circuits, coverage: state.coverage, sqft: state.sqft || 0 };
  const results = byId('sizing-results');
  results.style.display = 'block';
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  buzz('notificationOccurred', 'success');
}

const GENERATOR_FIELDS = {
  totalLoadWatts: 'sizing-calc-group',
  sqft: 'sizing-size-group',
  name: 'gen-name',
  phone: 'gen-phone'
};

function submitGeneratorLead() {
  const result = state.genResult;
  if (!result) return;
  const data = {
    type: 'generator_lead',
    name: inputValue('gen-name'),
    phone: inputValue('gen-phone'),
    sqft: result.sqft,
    totalLoadWatts: result.watts,
    requiredKW: result.requiredKW,
    coverage: result.coverage,
    circuits: result.circuits,
    recommended: result.recommended?.model ?? null,
    recommendedKW: result.recommended?.kw ?? null,
    alternative: result.alternative?.model ?? null,
    exceedsTool: result.exceedsTool
  };
  if (!showErrors(GENERATOR_FIELDS, contactProblems(data))) return;

  sendRequest({
    data,
    button: byId('gen-submit'),
    fields: GENERATOR_FIELDS,
    success: result.exceedsTool
      ? 'We have your request. A licensed electrician needs to size this one, and we will contact you about it.'
      : `We have your quote request. The Generac ${result.recommended.model} is an estimate. A licensed electrician must confirm the size before you buy.`
  });
}

// ── Maintenance ──
const MAINT_FIELDS = {
  service: 'maint-service-group',
  name: 'maint-name',
  phone: 'maint-phone',
  generatorModel: 'maint-model',
  address: 'maint-address',
  preferredDate: 'maint-date',
  preferredTime: 'maint-time',
  notes: 'maint-notes'
};

function localDate(daysAhead) {
  const day = new Date();
  day.setDate(day.getDate() + daysAhead);
  const pad = (number) => String(number).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function selectMaintService(btn) {
  pick(btn, '.maint-list');
  state.selectedMaint = btn.dataset.service;
  const service = MAINT_SERVICES[state.selectedMaint];
  const form = byId('maint-form');
  form.style.display = 'block';
  byId('maint-service-name').textContent = `${service.name} — ${service.price}`;
  byId('maint-date').min = localDate(1);
  form.scrollIntoView({ behavior: 'smooth' });
}

function submitMaintRequest() {
  const service = MAINT_SERVICES[state.selectedMaint];
  if (!service) return;
  const data = {
    type: 'maintenance_request',
    service: service.name,
    serviceCode: service.code,
    name: inputValue('maint-name'),
    phone: inputValue('maint-phone'),
    generatorModel: inputValue('maint-model'),
    address: inputValue('maint-address'),
    notes: inputValue('maint-notes'),
    preferredDate: byId('maint-date').value,
    preferredTime: byId('maint-time').value
  };
  const problems = contactProblems(data);
  if (data.preferredDate && data.preferredDate < localDate(1)) {
    problems.preferredDate = 'Please choose a day from tomorrow on.';
  }
  if (!showErrors(MAINT_FIELDS, problems)) return;

  sendRequest({
    data,
    button: byId('maint-submit'),
    fields: MAINT_FIELDS,
    success: `We have your ${service.name} request. It is not booked until we confirm a time with you.`
  });
}

// ── Sending a request ──
const SEND_TIMEOUT_MS = 15000;
const RETRY_WAITS_MS = [1000, 3000];
const SEND_DATA_LIMIT_BYTES = 4096; // Telegram's limit for sendData

let sending = false;
let lastSent = null; // { content, submissionId } so the same request keeps its ID

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function newId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return 'app-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

/** 'server' when Telegram signed this visit, 'chat' from a chat keyboard button, else 'none'. */
function sendRoute() {
  if (tg.initData) return 'server';
  if (typeof tg.sendData === 'function' && tg.platform && tg.platform !== 'unknown') return 'chat';
  return 'none';
}

async function postJson(path, body, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(getBackendUrl() + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': tg.initData || '' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  } finally {
    clearTimeout(timer);
  }
}

function showStatus(button, message, { retry = null, call = false, busy = false } = {}) {
  const box = button.parentElement.querySelector('.send-status');
  box.replaceChildren();
  box.hidden = !message;
  box.classList.toggle('busy', busy);
  if (!message) return;
  const text = document.createElement('p');
  text.textContent = message;
  box.appendChild(text);
  if (retry) {
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'retry-btn';
    again.textContent = 'Try Again';
    again.addEventListener('click', retry);
    box.appendChild(again);
  }
  if (call) {
    const link = document.createElement('a');
    link.className = 'call-link';
    link.href = PHONE_LINK;
    link.textContent = `Call ${PHONE}`;
    box.appendChild(link);
  }
  box.scrollIntoView({ block: 'nearest' });
}

async function sendRequest(request) {
  if (sending) return;
  sending = true;
  request.button.classList.add('loading');
  request.button.disabled = true;
  try {
    await deliver(request);
  } finally {
    sending = false;
    request.button.classList.remove('loading');
    request.button.disabled = false;
  }
}

async function deliver(request) {
  const { data, button, fields, success } = request;
  const content = JSON.stringify(data);
  const submissionId = lastSent?.content === content ? lastSent.submissionId : newId();
  const body = { submissionId, ...data };
  const route = sendRoute();

  if (route === 'none') {
    showStatus(button, 'Your request was not sent. Please open this app from our Telegram bot, or call us.', { call: true });
    return;
  }
  if (route === 'chat') {
    // Telegram gives no result here and closes the app, so promise nothing yet.
    const message = JSON.stringify(body);
    if (new TextEncoder().encode(message).length > SEND_DATA_LIMIT_BYTES) {
      showStatus(button, 'Your request was not sent because it is too long. Please shorten your notes.', { call: true });
      return;
    }
    try {
      tg.sendData(message);
      showStatus(button, 'Sending through Telegram. Look for our reply in the chat. If you do not see one, please call us.', { call: true });
    } catch {
      showStatus(button, 'Your request was not sent. Please call us.', { call: true });
    }
    return;
  }

  lastSent = { content, submissionId };
  showStatus(button, 'Sending…', { busy: true });
  let answer = await postJson('/api/miniapp/submit', body, SEND_TIMEOUT_MS);
  for (const pause of RETRY_WAITS_MS) {
    if (!isWorthRetrying(answer)) break;
    showStatus(button, 'Still trying to reach us…', { busy: true });
    await wait(pause);
    answer = await postJson('/api/miniapp/submit', body, SEND_TIMEOUT_MS);
  }

  if (isAccepted(answer)) {
    showStatus(button, '');
    const receipt = answer.body.data.receipt;
    showSuccess(success, receipt?.receipt_id || receipt?.request_id || receipt?.id || receipt?.approval_id);
    return;
  }

  const problems = answer.body?.data?.fields;
  if (answer.status === 400 && problems && typeof problems === 'object') {
    showStatus(button, 'Your request was not sent. Please check the details marked above.', { call: true });
    if (!showErrors(fields, problems)) return;
  }
  buzz('notificationOccurred', 'error');
  if (answer.status === 401 || answer.status === 403) {
    showStatus(button, 'Your request was not sent because your Telegram sign-in ran out. Please close this app and open it again, or call us.', { call: true });
  } else if (answer.status === 429) {
    showStatus(button, 'Your request was not sent. Please wait a minute and try again.', { retry: () => sendRequest(request), call: true });
  } else if (answer.status >= 400 && answer.status < 500) {
    showStatus(button, 'Your request was not sent. We could not accept these details. Please check them or call us.', { call: true });
  } else {
    showStatus(button, 'Your request was not sent. We could not reach our system.', { retry: () => sendRequest(request), call: true });
  }
}

const isAccepted = ({ status, body }) => (
  status >= 200 && status < 300 && body?.success === true && body.data?.received === true
);

// Nothing came back, the server is struggling, or a proxy answered for it.
const isWorthRetrying = (answer) => (
  answer.status === 0 || answer.status >= 500 || (answer.status < 300 && !isAccepted(answer))
);

function showSuccess(message, reference) {
  byId('success-message').textContent = message;
  byId('success-reference').textContent = reference ? `Reference: ${reference}` : '';
  navigateTo('success');
  buzz('notificationOccurred', 'success');
}

function getBackendUrl() {
  if (typeof CONFIG !== 'undefined' && CONFIG.apiBaseUrl) {
    return CONFIG.apiBaseUrl;
  }
  const currentHost = window.location.hostname;
  if (currentHost === 'localhost' || currentHost === '127.0.0.1') {
    return 'http://localhost:18790';
  }
  return 'https://echo.phoenixelectric.life';
}

// ─── Customer chat (rides the echo-bot hub: POST /api/miniapp/chat) ─────────
const CHAT_TIMEOUT_MS = 45000;
const chatQuestions = [];
let inMemoryChatSessionId = null;

function chatSessionId() {
  if (inMemoryChatSessionId) return inMemoryChatSessionId;

  let sid = null;
  try { sid = localStorage.getItem('phoenix-chat-session'); } catch (e) { /* private mode */ }
  if (!sid) {
    sid = 'web-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    try { localStorage.setItem('phoenix-chat-session', sid); } catch (e) { /* keep in-memory */ }
  }
  inMemoryChatSessionId = sid;
  return inMemoryChatSessionId;
}

function appendChatBubble(text, who) {
  const list = document.getElementById('chat-messages');
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble ' + who;
  bubble.textContent = text;
  list.appendChild(bubble);
  list.scrollTop = list.scrollHeight;
  return bubble;
}

// `again` is the question from a failed try. Nothing is resent without a tap: the
// assistant would remember a silent repeat as a second question.
async function sendChatMessage(again) {
  const input = byId('chat-input');
  const sendBtn = byId('chat-send');
  const message = again || input.value.trim();
  if (!message || sendBtn.disabled) return;
  if (!tg.initData) {
    appendChatBubble(`Chat needs to be opened from our Telegram bot's menu. You can also call us at ${PHONE}.`, 'ai error');
    return;
  }

  const question = appendChatBubble(message, 'user');
  if (!again || input.value.trim() === again) input.value = '';
  sendBtn.disabled = true;
  byId('chat-typing').style.display = 'block';
  const answer = await postJson('/api/miniapp/chat', { message, sessionId: chatSessionId() }, CHAT_TIMEOUT_MS);
  sendBtn.disabled = false;
  byId('chat-typing').style.display = 'none';

  chatQuestions.push(message);
  byId('chat-to-request').hidden = false;
  const reply = answer.status === 200 && answer.body?.success === true && answer.body.data?.response;
  if (reply) {
    appendChatBubble(String(reply), 'ai');
  } else {
    chatQuestions.pop();
    byId('chat-to-request').hidden = chatQuestions.length === 0;
    if (!input.value) input.value = message;
    const failure = appendChatBubble(chatFailure(answer.status), 'ai error');
    addChatActions(failure, question, message, answer.status);
  }
  input.focus();
}

function addChatActions(failure, question, message, status) {
  if (status !== 401 && status !== 403) {
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'retry-btn';
    again.textContent = 'Try Again';
    again.addEventListener('click', () => {
      if (byId('chat-send').disabled) return;
      failure.remove();
      question.remove();
      sendChatMessage(message);
    });
    failure.appendChild(again);
  }
  const call = document.createElement('a');
  call.className = 'call-link';
  call.href = PHONE_LINK;
  call.textContent = `Call ${PHONE}`;
  failure.appendChild(call);
  failure.scrollIntoView({ block: 'nearest' });
}

function chatFailure(status) {
  if (status === 401 || status === 403) {
    return `Your Telegram sign-in ran out. Please close this app and open it again, or call us at ${PHONE}.`;
  }
  if (status === 429) return `That was a lot of questions at once. Please wait a minute, or call us at ${PHONE}.`;
  return `We couldn't answer right now. You can try again, or call us at ${PHONE}.`;
}

// Carry the customer's own words into a request, so they do not type it twice.
function chatToRequest() {
  byId('service-notes').value = chatQuestions.join('\n');
  navigateTo('service-request');
  setError(byId('service-notes'), notesProblem('service-notes'));
}

// ── Contact details ──
// Typed once, used on every form. Kept only while the app is open.
const CONTACT_INPUTS = {
  name: ['service-name', 'gen-name', 'maint-name'],
  phone: ['service-phone', 'gen-phone', 'maint-phone'],
  address: ['service-address', 'maint-address']
};

function setUpContactDetails() {
  const user = tg.initDataUnsafe?.user;
  const telegramName = [user?.first_name, user?.last_name].filter(Boolean).join(' ');
  for (const [key, ids] of Object.entries(CONTACT_INPUTS)) {
    for (const id of ids) {
      if (key === 'name') byId(id).value = telegramName.slice(0, byId(id).maxLength);
      byId(id).addEventListener('input', (event) => {
        for (const other of ids) if (other !== id) byId(other).value = event.target.value;
      });
    }
  }
}

// ── Start ──
setUpContactDetails();
tg.BackButton.onClick(() => navigateTo('home'));
document.querySelectorAll('.circuit-grid input').forEach((box) => box.addEventListener('change', clearSizing));
document.querySelectorAll('input, textarea, select').forEach((field) => {
  field.addEventListener('input', () => {
    if (field.hasAttribute('aria-invalid')) setError(field, '');
  });
});
byId('chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    sendChatMessage();
  }
});
if (startScreen()) navigateTo(startScreen());
