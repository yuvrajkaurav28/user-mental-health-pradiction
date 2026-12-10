/* =========================================================
   MindCheck – script.js  (Vanilla JS, no dependencies)
   ========================================================= */

/* ---------- Config ---------- */
const API_BASE = 'https://user-mental-health-pradiction.onrender.com';
const REQUEST_TIMEOUT_MS = 15000;

// Score scale + theme ranges. Change these to match your model's real output range.
const SCORE_MAX = 10;
const RANGES = {
  low:  { max: 5 },   // score <  5  -> low  (amber / coral)
  mid:  { max: 7 },   // score <  7  -> mid  (blue / indigo)
                      // score >= 7  -> high (green / teal)
};

const RESULT_COPY = {
  low: {
    chip: 'Lower range',
    title: 'Some signals need attention',
    message: 'The habits entered point to a lower predicted score. Sleep, stress and screen time are good places to look first.',
  },
  mid: {
    chip: 'Mid range',
    title: 'Steady, with room to improve',
    message: 'The prediction sits in the middle. Small changes to sleep, activity or phone time could move it in the right direction.',
  },
  high: {
    chip: 'Higher range',
    title: 'Looking balanced',
    message: 'The habits entered point to a higher predicted score. Keep an eye on sleep and activity to keep it there.',
  },
};

/* ---------- Validation rules (mirror the Pydantic StudentData model) ---------- */
const ENUMS = {
  gender: ['Male', 'Female'],
  academic_level: ['Undergraduate', 'Graduate', 'High School'],
  most_used_platform: ['Facebook', 'LinkedIn', 'Instagram', 'Snapchat', 'Twitter', 'YouTube', 'TikTok', 'LINE', 'KakaoTalk', 'VKontakte', 'WhatsApp', 'WeChat'],
  purpose_of_use: ['Networking', 'Education', 'Entertainment', 'News'],
  stress_level: ['Medium', 'Low', 'Very High', 'High'],
};

const FIELDS = {
  age:                     { type: 'int',    gt: 10, le: 100, label: 'Age' },
  gender:                  { type: 'enum',   label: 'Gender' },
  country:                 { type: 'text',   label: 'Country' },
  academic_level:          { type: 'enum',   label: 'Academic level' },
  most_used_platform:      { type: 'enum',   label: 'Most used platform' },
  purpose_of_use:          { type: 'enum',   label: 'Main purpose' },
  avg_daily_usage_hours:   { type: 'float',  ge: 0, le: 24, label: 'Daily usage' },
  daily_unlocks:           { type: 'int',    ge: 0, label: 'Phone unlocks' },
  study_hours:             { type: 'float',  ge: 0, le: 24, label: 'Study hours' },
  physical_activity_hours: { type: 'float',  ge: 0, le: 24, label: 'Physical activity' },
  sleep_hours_per_night:   { type: 'float',  ge: 0, le: 24, label: 'Sleep hours' },
  stress_level:            { type: 'enum',   label: 'Stress level' },
};

/* ---------- DOM ---------- */
const $ = (sel) => document.querySelector(sel);
const form        = $('#predictForm');
const submitBtn   = $('#submitBtn');
const formError   = $('#formError');
const resultPanel = $('#resultPanel');
const gaugeFill   = $('#gaugeFill');
const scoreValue  = $('#scoreValue');
const scoreScale  = $('#scoreScale');
const rangeChip   = $('#rangeChip');
const resultTitle = $('#resultTitle');
const resultMsg   = $('#resultMessage');
const apiStatus   = $('#apiStatus');

const GAUGE_LEN = 2 * Math.PI * 52; // circle r=52

/* =========================================================
   1. LIVE BACKGROUND
   Colours + speed come from CSS variables (so the 1.5s theme
   transition is handled by CSS). Here we only read --speed
   every frame and advance time by it, so motion eases
   smoothly between energetic / steady / relaxed.
   ========================================================= */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const blobEls = [...document.querySelectorAll('.blob')];
const blobCfg = [
  { ax: 0.34, ay: 0.26, fx: 0.11, fy: 0.09, px: 0.0, py: 1.2, cx: 0.25, cy: 0.25 },
  { ax: 0.30, ay: 0.32, fx: 0.08, fy: 0.12, px: 2.1, py: 0.4, cx: 0.75, cy: 0.30 },
  { ax: 0.36, ay: 0.28, fx: 0.10, fy: 0.07, px: 4.0, py: 2.6, cx: 0.55, cy: 0.75 },
  { ax: 0.28, ay: 0.34, fx: 0.13, fy: 0.10, px: 5.3, py: 3.7, cx: 0.15, cy: 0.80 },
];

const bubbleHost = $('#bubbles');
const bubbles = Array.from({ length: 16 }, () => {
  const el = document.createElement('span');
  el.className = 'bubble';
  const size = 8 + Math.random() * 34;
  el.style.width = el.style.height = size + 'px';
  bubbleHost.appendChild(el);
  return {
    el, size,
    x: Math.random(), y: Math.random(),
    vx: (Math.random() - 0.5) * 0.02,
    vy: -(0.01 + Math.random() * 0.03),
    wob: Math.random() * 6.28,
  };
});

let t = 0;
let last = performance.now();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  const raw = parseFloat(getComputedStyle(document.body).getPropertyValue('--speed')) || 0.7;
  const speed = reduceMotion ? 0.08 : raw;
  t += dt * speed;

  const w = window.innerWidth;
  const h = window.innerHeight;

  blobEls.forEach((el, i) => {
    const c = blobCfg[i];
    const x = w * (c.cx + c.ax * Math.sin(t * c.fx * 6.28 + c.px) * 0.9) - el.offsetWidth / 2;
    const y = h * (c.cy + c.ay * Math.cos(t * c.fy * 6.28 + c.py) * 0.9) - el.offsetHeight / 2;
    const s = 1 + 0.12 * Math.sin(t * 0.7 + i);
    el.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  });

  bubbles.forEach((b) => {
    b.x += b.vx * dt * speed;
    b.y += b.vy * dt * speed;
    if (b.y < -0.08) { b.y = 1.08; b.x = Math.random(); }
    if (b.x < -0.05) b.x = 1.05;
    if (b.x > 1.05) b.x = -0.05;
    const sway = Math.sin(t * 1.2 + b.wob) * 14;
    b.el.style.transform = `translate(${b.x * w + sway}px, ${b.y * h}px)`;
  });

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* =========================================================
   2. THEMING
   ========================================================= */
function rangeFor(score) {
  if (score < RANGES.low.max) return 'low';
  if (score < RANGES.mid.max) return 'mid';
  return 'high';
}

function setTheme(name) {
  document.body.classList.remove('theme-idle', 'theme-low', 'theme-mid', 'theme-high');
  document.body.classList.add(`theme-${name}`);
}

/* =========================================================
   3. FORM HELPERS
   ========================================================= */
function fieldWrap(name) { return form.querySelector(`.field[data-field="${name}"]`); }

function setFieldError(name, message) {
  const wrap = fieldWrap(name);
  if (!wrap) return false;
  wrap.classList.add('invalid');
  wrap.querySelector('.err').textContent = message;
  // restart shake animation
  wrap.style.animation = 'none'; void wrap.offsetWidth; wrap.style.animation = '';
  return true;
}

function clearErrors() {
  form.querySelectorAll('.field.invalid').forEach((f) => f.classList.remove('invalid'));
  hideBanner();
}

function showBanner(title, items = []) {
  formError.innerHTML = '';
  const strong = document.createElement('strong');
  strong.textContent = title;
  formError.appendChild(strong);
  if (items.length) {
    const ul = document.createElement('ul');
    items.forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      ul.appendChild(li);
    });
    formError.appendChild(ul);
  }
  formError.hidden = false;
}
function hideBanner() { formError.hidden = true; formError.innerHTML = ''; }

/** Read values and validate on the client (same rules as Pydantic). */
function collectAndValidate() {
  const data = {};
  const problems = {};

  for (const [name, rule] of Object.entries(FIELDS)) {
    const raw = (form.elements[name].value ?? '').trim();

    if (raw === '') { problems[name] = `${rule.label} is required.`; continue; }

    if (rule.type === 'text') { data[name] = raw; continue; }

    if (rule.type === 'enum') {
      if (!ENUMS[name].includes(raw)) problems[name] = `Choose a valid ${rule.label.toLowerCase()}.`;
      else data[name] = raw;
      continue;
    }

    const num = Number(raw);
    if (!Number.isFinite(num)) { problems[name] = `${rule.label} must be a number.`; continue; }
    if (rule.type === 'int' && !Number.isInteger(num)) { problems[name] = `${rule.label} must be a whole number.`; continue; }
    if (rule.gt !== undefined && !(num > rule.gt)) { problems[name] = `${rule.label} must be greater than ${rule.gt}.`; continue; }
    if (rule.ge !== undefined && !(num >= rule.ge)) { problems[name] = `${rule.label} must be at least ${rule.ge}.`; continue; }
    if (rule.le !== undefined && !(num <= rule.le)) { problems[name] = `${rule.label} must be ${rule.le} or less.`; continue; }
    data[name] = num;
  }
  return { data, problems };
}

/* =========================================================
   4. RESULT UI
   ========================================================= */
function setPanelState(state) { resultPanel.dataset.state = state; }

function animateNumber(el, to, ms = 1400) {
  const start = performance.now();
  const ease = (p) => 1 - Math.pow(1 - p, 3);
  (function tick(now) {
    const p = Math.min((now - start) / ms, 1);
    el.textContent = (to * ease(p)).toFixed(2);
    if (p < 1) requestAnimationFrame(tick);
  })(start);
}

function showResult(score) {
  const range = rangeFor(score);
  const copy = RESULT_COPY[range];

  rangeChip.textContent = copy.chip;
  resultTitle.textContent = copy.title;
  resultMsg.textContent = copy.message;
  scoreScale.textContent = `out of ${SCORE_MAX}`;

  gaugeFill.style.strokeDasharray = GAUGE_LEN;
  gaugeFill.style.strokeDashoffset = GAUGE_LEN;
  scoreValue.textContent = '0.00';

  setPanelState('result');
  setTheme(range); // 1.5s CSS transition handles the colour + speed change

  requestAnimationFrame(() => requestAnimationFrame(() => {
    const pct = Math.max(0, Math.min(score / SCORE_MAX, 1));
    gaugeFill.style.strokeDashoffset = GAUGE_LEN * (1 - pct);
    animateNumber(scoreValue, score);
  }));

  if (window.matchMedia('(max-width: 959px)').matches) {
    resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* =========================================================
   5. API
   ========================================================= */
/** Turn FastAPI's 422 `detail` array into per-field messages. */
function handleValidationError(detail) {
  const leftovers = [];
  if (Array.isArray(detail)) {
    detail.forEach((d) => {
      const loc = Array.isArray(d.loc) ? d.loc : [];
      const field = loc[loc.length - 1];
      const msg = d.msg || 'Invalid value.';
      if (typeof field === 'string' && setFieldError(field, msg)) return;
      leftovers.push(msg);
    });
  } else if (typeof detail === 'string') {
    leftovers.push(detail);
  }
  showBanner('The server rejected some values', leftovers.length ? leftovers : ['Please fix the highlighted fields and try again.']);
  const firstBad = form.querySelector('.field.invalid input, .field.invalid select');
  if (firstBad) firstBad.focus();
}

async function requestPrediction(payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });

    let body = null;
    try { body = await res.json(); } catch { /* non-JSON response */ }

    if (!res.ok) {
      const err = new Error('http');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.classList.toggle('loading', isLoading);
  submitBtn.querySelector('.btn-label').textContent = isLoading ? 'Predicting…' : 'Predict score';
  submitBtn.setAttribute('aria-busy', String(isLoading));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();

  const { data, problems } = collectAndValidate();
  const names = Object.keys(problems);
  if (names.length) {
    names.forEach((n) => setFieldError(n, problems[n]));
    showBanner('Check the highlighted fields', []);
    form.elements[names[0]].focus();
    return;
  }

  setLoading(true);
  setPanelState('loading');

  try {
    const json = await requestPrediction(data);
    const score = Number(json?.prediction_mental_health_issue);
    if (!Number.isFinite(score)) throw new Error('bad-response');

    showResult(score);
    setApiStatus('online');
  } catch (err) {
    setPanelState('empty');
    setTheme('idle');

    if (err.name === 'AbortError') {
      showBanner('The request timed out', ['The API took too long to answer. Check that the server is running and try again.']);
      setApiStatus('offline');
    } else if (err.message === 'http' && err.status === 422) {
      handleValidationError(err.body?.detail);
    } else if (err.message === 'http') {
      const detail = typeof err.body?.detail === 'string' ? err.body.detail : null;
      showBanner(`Server error (${err.status})`, [
        detail || 'The model could not process this request. Check the uvicorn terminal for the traceback.',
      ]);
    } else if (err.message === 'bad-response') {
      showBanner('Unexpected response', ['The API replied without a valid prediction value.']);
    } else {
      showBanner('Cannot reach the API', [
        `Could not connect to ${API_BASE}.`,
        'Make sure uvicorn is running: uvicorn main:app --port 8000 --reload',
      ]);
      setApiStatus('offline');
    }
  } finally {
    setLoading(false);
  }
});

/* Clear field error as soon as the user edits it */
form.addEventListener('input', (e) => {
  const wrap = e.target.closest('.field');
  if (wrap) wrap.classList.remove('invalid');
});

form.addEventListener('reset', () => {
  clearErrors();
  setPanelState('empty');
  setTheme('idle');
});

/* =========================================================
   6. API STATUS (GET /)
   ========================================================= */
function setApiStatus(status) {
  apiStatus.dataset.status = status;
  apiStatus.querySelector('span').textContent =
    status === 'online' ? 'API connected' : status === 'offline' ? 'API unreachable' : 'Checking API…';
}

async function pingApi() {
  try {
    const res = await fetch(`${API_BASE}/`, { method: 'GET' });
    setApiStatus(res.ok ? 'online' : 'offline');
  } catch {
    setApiStatus('offline');
  }
}
pingApi();
