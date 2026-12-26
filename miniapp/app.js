/* =============================================
   PHOENIX ELECTRIC — TELEGRAM MINI APP ENGINE
   app.js — The Brain
   ============================================= */

const PHONE = '(720) 441-7499';
const PHONE_LINK = 'tel:+17204417499';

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

// ── Danger words ──
// From danger-rules.js, which phoenix-echo-bot shares byte for byte. If that file did not
// load, every message gets the warning: an unneeded one costs a moment.
// Two levels: `certain` shows the full red warning, `possible` a shorter one.
const { dangerLevel, SAFETY_FIRST, IF_NOW, DANGER_LINE } = window.PHOENIX_DANGER || {
  dangerLevel: (value) => (String(value ?? '').trim() ? 'certain' : 'none'),
  SAFETY_FIRST: `In danger? Leave and call 911, then call us at ${PHONE}.\n\n¿En peligro? Salga y llame al 911, y luego llámenos al ${PHONE}.`,
  IF_NOW: 'If this is happening now: leave and call 911 first. / Si esto está pasando ahora: salga y llame primero al 911.',
  DANGER_LINE: 'In danger? Leave and call 911. / ¿En peligro? Salga y llame al 911.'
};
const looksLikeEmergency = (value) => dangerLevel(value) === 'certain';
// Every box where a customer may describe something, on each form. Names and phone numbers are
// left out: a surname such as Sparks or Burns is not a warning sign, and the rules cannot tell
// a bare name from a message. The generator sizing form has only a name and a phone number.
const serviceWords = () => `${inputValue('service-notes')}\n${inputValue('service-address')}`;
const maintenanceWords = () => `${inputValue('maint-model')}\n${inputValue('maint-notes')}\n${inputValue('maint-address')}`;
const warningFor = (level) => ({ certain: SAFETY_FIRST, possible: IF_NOW })[level] || '';

/** Show a typed-words warning in `id`: the full one, the short one, or none. `always` is for the Emergency button. */
function showDangerNote(id, level, always = false) {
  const note = byId(id);
  const look = byId(`${id}-look`);
  note.hidden = !always && level !== 'certain';
  look.hidden = always || level !== 'possible';
  look.textContent = IF_NOW;
}

// ── State ──
const state = {
  category: null,
  urgency: null,
  property: null,
  homeSize: null,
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
  updateEmergencyNotes();
}

/** Show the 911 notice as soon as the customer picks Emergency or types danger words. */
function updateEmergencyNotes() {
  showDangerNote('emergency-note', dangerLevel(serviceWords()), state.urgency === 'emergency');
  showDangerNote('maint-emergency-note', dangerLevel(maintenanceWords()));
}

function selectProperty(btn) {
  pick(btn, '.urgency-row');
  state.property = btn.dataset.prop;
}

const LOCATION_WAIT_MS = 15000;
let findingLocation = null; // the lookup going on now, so a late answer to an older one is ignored

function shareLocation() {
  const note = byId('location-note');
  const manager = tg.LocationManager;
  state.location = null; // a failed new try must not send the old place
  if (!manager) {
    note.textContent = 'Location sharing needs Telegram on a phone. Please type your address instead.';
    return;
  }
  const lookup = {};
  findingLocation = lookup;
  note.textContent = 'Looking for your location…';
  const finish = (loc) => {
    if (findingLocation !== lookup) return;
    findingLocation = null;
    clearTimeout(lookup.timer);
    if (!loc) {
      note.textContent = 'We could not get your location. Please type your address instead.';
      return;
    }
    state.location = { lat: loc.latitude, lng: loc.longitude };
    note.textContent = '✓ Location added to your request.';
    buzz('notificationOccurred', 'success');
  };
  lookup.timer = setTimeout(finish, LOCATION_WAIT_MS, null);
  manager.init(() => {
    if (manager.isLocationAvailable) manager.getLocation(finish);
    else finish(null);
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
  if (findingLocation && !data.address) {
    problems.address = 'We are still looking for your location. Please wait a moment, or type your address.';
  }
  if (!showErrors(SERVICE_FIELDS, problems)) return;

  sendRequest({
    data,
    button: byId('service-submit'),
    fields: SERVICE_FIELDS,
    emergency: data.urgency === 'emergency' || looksLikeEmergency(serviceWords()),
    possible: dangerLevel(serviceWords()) === 'possible',
    success: 'We have your request. Phoenix Electric will contact you to follow up.'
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
  state.homeSize = btn.dataset.size;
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
  const problems = {};
  if (!state.homeSize) problems.homeSize = 'Please choose your home size. If you are not sure, pick "I don\'t know".';
  if (checked.length === 0) {
    problems.calc = `Please pick at least one item to keep on. Home size alone is not enough to suggest a generator. Not sure? Call us at ${PHONE}.`;
  }
  if (Object.keys(problems).length > 0) {
    clearSizing();
    showErrors({ homeSize: 'sizing-size-group', calc: 'sizing-calc-group' }, problems);
    return;
  }
  const circuits = checked.map((box) => box.dataset.label);
  const result = sizeGenerator({
    homeSize: state.homeSize,
    watts: checked.map((box) => parseInt(box.value, 10)),
    coverage: state.coverage
  });
  const { recommended, alternative, electricianOnly } = result;

  byId('load-summary').innerHTML =
    `Estimated load: <strong>${electricianOnly ? 'at least ' : ''}${(result.watts / 1000).toFixed(1)} kW</strong> (${result.watts.toLocaleString()}W)<br>` +
    `Items picked: ${circuits.join(', ')}<br>` +
    `Counted: ${COVERAGE[state.coverage].name}<br>` +
    `Home size: ${HOME_SIZES[state.homeSize].shown}`;

  byId('sizing-too-big').style.display = result.exceedsTool ? 'block' : 'none';
  byId('too-big-title').textContent = electricianOnly || result.closeToRating ? 'An electrician needs to size this one' : 'Larger than this tool covers';
  let tooBig = 'What you picked, with your home size, adds up to more than the biggest size listed here, so we will not guess. Send your details and an electrician will size it with you.';
  if (result.closeToRating) tooBig = 'What you picked comes close to what the nearest generator size can deliver, and altitude, fuel and motor starting are not counted here. So we will not name a model or a price. Send your details and an electrician will size it with you.';
  if (electricianOnly) tooBig = 'For homes over 4,500 sq ft we do not guess a size or a price. Send your details and an electrician will size it with you.';
  byId('too-big-detail').textContent = tooBig;
  for (const id of ['recommended-gen', 'alt-gen', 'package-breakdown']) {
    byId(id).style.display = result.exceedsTool ? 'none' : 'block';
  }

  let total = null;
  if (!result.exceedsTool) {
    byId('recommended-gen').innerHTML = `
      <div class="gen-badge">★ Suggested size</div>
      <div class="gen-model">Generac ${recommended.model}</div>
      <div class="gen-detail">${recommended.kw} kW — Estimated for the items you picked only. An electrician confirms the size.</div>
      <div class="gen-detail">${recommended.labor} hours typical install time</div>
      <div class="gen-price">${money(recommended.list)} <small>generator unit</small></div>`;

    byId('alt-gen').style.display = alternative ? 'block' : 'none';
    byId('alt-gen').innerHTML = !alternative ? '' : `
      <div class="gen-badge">↑ Next Size Up</div>
      <div class="gen-model">Generac ${alternative.model}</div>
      <div class="gen-detail">${alternative.kw} kW — Extra headroom for future additions</div>
      <div class="gen-price">${money(alternative.list)} <small>generator unit</small></div>`;

    byId('package-items').innerHTML = packageRow(`Generac ${recommended.model}`, recommended.list)
      + INSTALL_PACKAGE.map((item) => packageRow(item.name, item.list)).join('');
    total = Number(INSTALL_PACKAGE.reduce((sum, item) => sum + item.list, recommended.list).toFixed(2));
    byId('package-total').innerHTML = `
      <span class="total-label">Estimated Total</span>
      <span class="total-amount">${money(total)}</span>`;
  }

  state.genResult = { ...result, total, circuits, coverage: state.coverage, homeSize: state.homeSize };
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
    homeSize: result.homeSize,
    sqft: result.sqft,
    pickedWatts: result.pickedWatts,
    totalLoadWatts: result.watts,
    requiredKW: result.requiredKW,
    coverage: result.coverage,
    circuits: result.circuits,
    recommended: result.recommended?.model ?? null,
    recommendedKW: result.recommended?.kw ?? null,
    alternative: result.alternative?.model ?? null,
    estimatedTotal: result.total,
    exceedsTool: result.exceedsTool,
    closeToRating: result.closeToRating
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
    emergency: looksLikeEmergency(maintenanceWords()),
    possible: dangerLevel(maintenanceWords()) === 'possible',
    success: `We have your ${service.name} request. It is not booked until we confirm a time with you.`
  });
}

// ── Sending a request ──
const SEND_TIMEOUT_MS = 25000; // the bot asks the runtime, saves, then alerts staff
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

function showStatus(button, message, { retry = null, call = false, busy = false, emergency = false, possible = false } = {}) {
  const box = button.parentElement.querySelector('.send-status');
  box.replaceChildren();
  box.hidden = !message;
  box.classList.toggle('busy', busy);
  if (!message) return;
  if (emergency || possible) {
    const warning = document.createElement('p');
    warning.className = emergency ? 'notice danger' : 'notice look';
    warning.textContent = emergency ? SAFETY_FIRST : IF_NOW;
    box.appendChild(warning);
  }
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
  const { data, button, fields, success, emergency = false, possible = false } = request;
  const content = JSON.stringify(data);
  const submissionId = lastSent?.content === content ? lastSent.submissionId : newId();
  const body = { submissionId, ...data };
  const route = sendRoute();
  const say = (message, options = {}) => showStatus(button, message, { emergency, possible, ...options });

  if (route === 'none') {
    say('Your request was not sent. Please open this app from our Telegram bot, or call us.', { call: true });
    return;
  }
  if (route === 'chat') {
    // Telegram gives no result here and closes the app, so promise nothing yet.
    const message = JSON.stringify(body);
    if (new TextEncoder().encode(message).length > SEND_DATA_LIMIT_BYTES) {
      say('Your request was not sent because it is too long. Please shorten your notes.', { call: true });
      return;
    }
    try {
      tg.sendData(message);
      say('Sending through Telegram. Look for our reply in the chat. If you do not see one, please call us.', { call: true });
    } catch {
      say('Your request was not sent. Please call us.', { call: true });
    }
    return;
  }

  lastSent = { content, submissionId };
  say('Sending…', { busy: true });
  let answer = await postJson('/api/miniapp/submit', body, SEND_TIMEOUT_MS);
  for (const pause of RETRY_WAITS_MS) {
    if (!isWorthRetrying(answer)) break;
    say('Still trying to reach us…', { busy: true });
    await wait(pause);
    answer = await postJson('/api/miniapp/submit', body, SEND_TIMEOUT_MS);
  }

  if (isAccepted(answer)) {
    say('');
    showSuccess({ title: 'Request Received', message: success, reference: receiptNumber(answer), emergency, possible });
    return;
  }
  // Press the form's own button, so a retry is built and checked from what is on screen now.
  const again = () => button.click();
  const outcome = answer.body?.data;
  if (isWithStaff(answer)) {
    say('');
    showSuccess({
      title: 'Request Saved',
      message: 'We saved your request and alerted our staff. Nothing is booked yet: a person needs to contact you first. '
        + `If you do not hear from us, or you need help soon, call ${PHONE}.`,
      reference: outcome.reference,
      emergency,
      possible
    });
    return;
  }
  buzz('notificationOccurred', 'error');
  if (outcome?.received === true) {
    // An answer without a receipt cannot be looked up later, so it is not proof.
    say('We could not confirm that your request arrived. Please call us.', { call: true });
    return;
  }
  if (outcome?.saved === true) {
    say(`Please call us now. We saved your request${outcome.reference ? ` (reference ${outcome.reference})` : ''}, but no person has been told about it yet.`, { retry: again, call: true });
    return;
  }
  if (outcome?.saved === false) {
    say('Your request was not saved. Please call us.', { retry: again, call: true });
    return;
  }

  const problems = outcome?.fields;
  if (answer.status === 400 && problems && typeof problems === 'object') {
    say('Your request was not sent. Please check the details marked above.', { call: true });
    if (!showErrors(fields, problems)) return;
  }
  if (answer.status === 401) {
    say('Your request was not sent because your Telegram sign-in ran out. Please close this app and open it again, or call us.', { call: true });
  } else if (answer.status === 403) {
    say('Your request was not sent. Something is set up wrong on our side. Please call us.', { call: true });
  } else if (answer.status === 429) {
    say('Your request was not sent. Please wait a minute and try again.', { retry: again, call: true });
  } else if (answer.status >= 400 && answer.status < 500) {
    say('Your request was not sent. We could not accept these details. Please check them or call us.', { call: true });
  } else {
    // The connection may have dropped after the bot took it, so do not claim either way.
    say('We could not confirm that your request arrived. Please try again, or call us.', { retry: again, call: true });
  }
}

const receiptNumber = ({ body }) => {
  const { receipt_id: receiptId, request_id: requestId, id, approval_id: approvalId } = body?.data?.receipt || {};
  // 0 is a number that can be looked up too.
  const found = [receiptId, requestId, id, approvalId].find((value) => typeof value === 'number' || (typeof value === 'string' && value.trim()));
  return String(found ?? '');
};
const isOk = ({ status, body }) => status >= 200 && status < 300 && body?.success === true;
/** The office system took it and gave a number that can be looked up. */
const isAccepted = (answer) => isOk(answer) && answer.body.data?.received === true && Boolean(receiptNumber(answer));
/** The bot saved it and the note to staff was delivered. */
const isWithStaff = (answer) => (
  isOk(answer) && answer.body.data?.saved === true && answer.body.data.alerted === true && Boolean(answer.body.data.reference)
);

// Nothing came back, the server is struggling, or a proxy answered for it.
// An answer that says what happened to the request is final until the customer taps.
const isWorthRetrying = ({ status, body }) => (
  body?.data?.saved === undefined && body?.data?.received === undefined
  && (status === 0 || status >= 500 || status < 300)
);

function showSuccess({ title, message, reference, emergency, possible = false }) {
  byId('success-title').textContent = title;
  byId('success-message').textContent = message;
  byId('success-reference').textContent = `Reference: ${reference}`;
  showDangerNote('success-emergency', emergency ? 'certain' : possible ? 'possible' : 'none');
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
    if (warningFor(dangerLevel(message))) appendChatBubble(warningFor(dangerLevel(message)), 'ai error');
    appendChatBubble(`Chat needs to be opened from our Telegram bot's menu. You can also call us at ${PHONE}.`, 'ai error');
    return;
  }

  const question = appendChatBubble(message, 'user');
  byId('chat-to-request').hidden = false;
  // Shown before anything is sent, so it does not wait for the server: the full warning or the short one.
  const warning = warningFor(dangerLevel(message));
  if (warning && !again) appendChatBubble(warning, 'ai error');
  if (!again || input.value.trim() === again) input.value = '';
  sendBtn.disabled = true;
  byId('chat-typing').style.display = 'block';
  const answer = await postJson('/api/miniapp/chat', { message, sessionId: chatSessionId() }, CHAT_TIMEOUT_MS);
  sendBtn.disabled = false;
  byId('chat-typing').style.display = 'none';

  const reply = answer.status === 200 && answer.body?.success === true && answer.body.data?.response;
  if (reply) {
    // The bot starts its answer with the same warning. It is on screen already, so it is not shown twice.
    const said = [SAFETY_FIRST, IF_NOW].reduce((text, shown) => (warning && text.startsWith(shown) ? text.slice(shown.length).trim() : text), String(reply));
    if (said) appendChatBubble(said, 'ai');
  } else {
    if (!input.value) input.value = message;
    const failure = appendChatBubble(chatFailure(answer.status), 'ai error');
    addChatActions(failure, question, message, answer.status);
  }
  input.focus();
}

function addChatActions(failure, question, message, status) {
  if (status !== 401) {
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
  if (status === 401) {
    return `Your Telegram sign-in ran out. Please close this app and open it again, or call us at ${PHONE}.\n\n${DANGER_LINE}`;
  }
  if (status === 429) return `That was a lot of questions at once. Please wait a minute, or call us at ${PHONE}.\n\n${DANGER_LINE}`;
  return `We couldn't answer right now. You can try again, or call us at ${PHONE}.\n\n${DANGER_LINE}`;
}

// Carry the customer's own words into a request, so they do not type it twice.
function chatToRequest() {
  // Every question on screen, answered or not.
  byId('service-notes').value = [...document.querySelectorAll('.chat-bubble.user')].map((bubble) => bubble.textContent).join('\n');
  updateEmergencyNotes();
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
document.querySelectorAll('.cat-btn, .urgency-btn, .size-btn').forEach((btn) => {
  btn.setAttribute('aria-pressed', String(btn.classList.contains('selected')));
});
document.querySelectorAll('.circuit-grid input').forEach((box) => box.addEventListener('change', clearSizing));
document.querySelectorAll('input, textarea, select').forEach((field) => {
  field.addEventListener('input', () => {
    if (field.hasAttribute('aria-invalid')) setError(field, '');
  });
});
for (const id of ['service-notes', 'service-address', 'maint-notes', 'maint-model', 'maint-address']) byId(id).addEventListener('input', updateEmergencyNotes);
byId('chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    sendChatMessage();
  }
});
if (startScreen()) navigateTo(startScreen());
