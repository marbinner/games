const line = document.querySelector('#line');
const practice = document.querySelector('.practice');
const typing = document.querySelector('#typing');
const wpm = document.querySelector('#wpm');
const dialog = document.querySelector('dialog');
const apply = document.querySelector('#apply');
const adaptiveToggle = document.querySelector('#adaptive');

const lowercase = 'abcdefghijklmnopqrstuvwxyz';
const numbers = '0123456789';
const symbols = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33))
  .filter(char => !/[a-z0-9]/i.test(char)).join('');
const groups = {
  Lowercase: lowercase,
  Uppercase: lowercase.toUpperCase(),
  Numbers: numbers,
  Symbols: symbols,
  Space: ' ',
};
const defaults = lowercase + numbers + symbols;
const storagePrefix = 'ascii-practice.';

function read(key) {
  try { return localStorage.getItem(storagePrefix + key); }
  catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(storagePrefix + key, value); }
  catch { /* Keep playing in memory if storage is unavailable. */ }
}

const saved = read('characters');
let enabled = saved && /^[ -~]+$/.test(saved) ? saved : defaults;
let adaptive = read('adaptive') === 'true';
let stats = {};
try {
  const stored = JSON.parse(read('stats'));
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) stats = stored;
} catch { /* Ignore unreadable stats. */ }

function drawCharacter() {
  if (!adaptive) return enabled[Math.floor(Math.random() * enabled.length)];

  // Keep a baseline chance for every key. A few samples carry less weight.
  const weights = [...enabled].map(char => {
    const record = stats[char];
    return record ? 1 + 8 * record.misses / (record.attempts + 4) : 1;
  });
  let pick = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length; i++) {
    pick -= weights[i];
    if (pick < 0) return enabled[i];
  }
  return enabled.at(-1);
}

// Count five correct characters per word over the last 30 active seconds.
const completions = [];
let activeTime = 0;
let lastKey = null;

function updateSpeed(correct) {
  const now = performance.now();
  const gap = now - lastKey;
  const starting = lastKey === null || gap > 5000;
  lastKey = now;
  if (starting) return;

  activeTime += gap;
  if (correct) completions.push(activeTime);
  while (completions[0] <= activeTime - 30000) completions.shift();
  const duration = Math.max(1000, Math.min(activeTime, 30000));
  wpm.textContent = Math.round(completions.length * 12000 / duration);
}
typing.addEventListener('blur', () => { lastKey = null; });

const sideLength = 8;
let attempted = false;
let missTimer;

function highlight() {
  const current = line.children[sideLength];
  current.className = 'current';
  const target = current.dataset.char;
  typing.setAttribute('aria-label', 'Type ' + (target === ' ' ? 'space' : target));
  attempted = false;
}

function appendCharacter() {
  const char = drawCharacter();
  const glyph = document.createElement('span');
  glyph.dataset.char = char;
  glyph.textContent = char === ' ' ? '␣' : char;
  line.append(glyph);
}

function newLine() {
  // Reserve the left half for history so even the first target is centered.
  line.replaceChildren();
  for (let i = 0; i < sideLength; i++) {
    const slot = document.createElement('span');
    slot.className = 'past';
    line.append(slot);
  }
  for (let i = 0; i <= sideLength; i++) appendCharacter();
  highlight();
}

function type(char) {
  clearTimeout(missTimer);
  practice.classList.remove('miss');
  const current = line.children[sideLength];
  const target = current.dataset.char;
  const correct = char === target;
  updateSpeed(correct);
  if (!attempted) {
    const record = stats[target] ??= { attempts: 0, misses: 0 };
    record.attempts++;
    if (!correct) record.misses++;
    save('stats', JSON.stringify(stats));
    attempted = true;
  }
  if (!correct) {
    practice.classList.add('miss');
    missTimer = setTimeout(() => practice.classList.remove('miss'), 250);
    return;
  }
  current.className = 'past';
  line.firstElementChild.remove();
  appendCharacter();
  highlight();
}

let draft;
const controls = [];
for (const [name, chars] of Object.entries(groups)) {
  const section = document.createElement('section');
  const label = document.createElement('label');
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  label.append(toggle, name);
  section.append(label);
  toggle.onchange = () => {
    for (const char of chars) {
      if (toggle.checked) draft.add(char);
      else draft.delete(char);
    }
    updatePicker();
  };
  const keys = document.createElement('div');
  keys.className = 'keys';
  if (chars.length > 1) {
    for (const char of chars) {
      const key = document.createElement('button');
      key.textContent = char;
      key.onclick = () => {
        if (!draft.delete(char)) draft.add(char);
        updatePicker();
      };
      keys.append(key);
    }
    section.append(keys);
  }
  controls.push({ toggle, chars, keys });
  document.querySelector('#groups').append(section);
}

function updatePicker() {
  for (const { toggle, chars, keys } of controls) {
    const count = [...chars].filter(char => draft.has(char)).length;
    toggle.checked = count === chars.length;
    toggle.indeterminate = count > 0 && !toggle.checked;
    for (const key of keys.children) {
      key.setAttribute('aria-pressed', draft.has(key.textContent));
    }
  }
  apply.disabled = !draft.size;
}

function renderStats() {
  const table = document.querySelector('#stats table');
  const body = table.tBodies[0];
  body.replaceChildren();
  const rows = Object.entries(stats);
  rows.sort(([, a], [, b]) => b.misses / b.attempts - a.misses / a.attempts);
  let attempts = 0;
  let misses = 0;
  for (const [char, record] of rows) {
    attempts += record.attempts;
    misses += record.misses;
    const row = body.insertRow();
    row.insertCell().textContent = char === ' ' ? 'Space' : char;
    row.insertCell().textContent = record.attempts;
    row.insertCell().textContent = record.misses;
    row.insertCell().textContent = accuracy(record.attempts, record.misses);
  }
  table.hidden = !attempts;
  document.querySelector('#summary').textContent = attempts
    ? `${accuracy(attempts, misses)} first-try accuracy across ${attempts.toLocaleString()} ${attempts === 1 ? 'character' : 'characters'}.`
    : 'Start typing to see your first-try accuracy for each character.';
}

function accuracy(attempts, misses) {
  return Math.round(100 * (attempts - misses) / attempts) + '%';
}

function prepareSettings() {
  draft = new Set(enabled);
  adaptiveToggle.checked = adaptive;
  updatePicker();
}

document.querySelector('#defaults').onclick = () => {
  draft = new Set(defaults);
  updatePicker();
};
document.querySelector('#clear').onclick = () => {
  draft.clear();
  updatePicker();
};
apply.onclick = () => {
  adaptive = adaptiveToggle.checked;
  save('adaptive', adaptive);
  if (draft.size !== enabled.length || [...enabled].some(char => !draft.has(char))) {
    enabled = [...draft].join('');
    save('characters', enabled);
    newLine();
  }
  dialog.close();
};

newLine();
setupPractice({ prepare: prepareSettings, renderStats, onText: type });
