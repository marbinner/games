const line = document.querySelector('#line');
const practice = document.querySelector('.practice');
const typing = document.querySelector('#typing');
const wpm = document.querySelector('#wpm');
const dialog = document.querySelector('dialog');
const apply = document.querySelector('#apply');
const adaptiveToggle = document.querySelector('#adaptive');

const goal = document.querySelector('#goal');
const { groups, defaults } = KeyFluency;
let state = typingStorage.load();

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
  return gap;
}
function pause() { lastKey = null; }
typing.addEventListener('blur', pause);
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', pause);

const sideLength = 8;
const pending = [];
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
  const prompt = KeyFluency.choose(state, pending);
  pending.push(prompt);
  const { char } = prompt;
  const glyph = document.createElement('span');
  glyph.dataset.char = char;
  glyph.textContent = char === ' ' ? '␣' : char;
  line.append(glyph);
}

function newLine() {
  // Reserve the left half for history so even the first target is centered.
  pending.length = 0;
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
  const gap = updateSpeed(correct);
  if (!attempted) {
    KeyFluency.observe(state, pending[0], correct, gap);
    typingStorage.save(state);
    attempted = true;
  }
  if (!correct) {
    practice.classList.add('miss');
    missTimer = setTimeout(() => practice.classList.remove('miss'), 250);
    return;
  }
  current.className = 'past';
  pending.shift();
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
  apply.disabled = !draft.size || !goal.validity.valid || !goal.value;
}

const keyName = char => char === ' ' ? 'Space' : char;
const timing = r => r?.timed ? Math.round(r.ms) + ' ms' : '—';

function reviewText(r) {
  if (!state.adaptive || !r || r.stage < 0) return '';
  const left = KeyFluency.dueIn(r, state.turns, Date.now());
  if (left <= 0) return ' · Review due';
  if (r.stage < 3) return ` · Review after ${left} more ${left === 1 ? 'key' : 'keys'}`;
  return ' · Review from ' + new Date(r.due).toLocaleDateString();
}

function renderMap() {
  const map = document.querySelector('#key-map');
  const info = document.querySelector('#key-info');
  const goal = KeyFluency.goalMs(state);
  const rows = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const layout = [...rows, ...rows.slice(1).map(row => row.toUpperCase()), ...groups.Symbols.match(/.{1,11}/g), ' '];
  map.replaceChildren();
  let fluent = 0;
  let active;
  function inspect(button) {
    if (active) {
      active.classList.remove('active');
      active.tabIndex = -1;
    }
    active = button;
    active.classList.add('active');
    active.tabIndex = 0;
    const char = active.dataset.char;
    const r = state.stats[char];
    const name = document.createElement('strong');
    name.textContent = keyName(char);
    const detail = document.createElement('small');
    detail.textContent = `Goal ${state.goalWpm} WPM · ${Math.round(goal)} ms per key` + reviewText(r);
    const text = r
      ? `${Math.round(r.accuracy * 100)}% recent accuracy · ${timing(r)} · ${r.attempts.toLocaleString()} ${r.attempts === 1 ? 'attempt' : 'attempts'}`
      : 'No attempts yet';
    info.replaceChildren(name, text, detail);
  }
  for (const row of layout) {
    const strip = document.createElement('div');
    for (const char of row) {
      if (!state.enabled.includes(char)) continue;
      const button = document.createElement('button');
      button.dataset.char = char;
      button.textContent = keyName(char);
      button.className = KeyFluency.status(state.stats[char], goal);
      if (button.className === 'fluent') fluent++;
      button.setAttribute('aria-label', keyName(char) + ', ' + (button.className === 'unseen' ? 'learning' : button.className));
      button.tabIndex = -1;
      button.onpointerenter = button.onfocus = button.onclick = () => inspect(button);
      strip.append(button);
    }
    if (strip.childElementCount) map.append(strip);
  }
  const buttons = [...map.querySelectorAll('button')];
  map.onkeydown = event => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const i = buttons.indexOf(event.target);
    buttons[(i + step + buttons.length) % buttons.length].focus();
  };
  inspect(buttons.find(b => b.dataset.char === pending[0].char) || buttons[0]);
  document.querySelector('#coverage').textContent = `${fluent} / ${buttons.length} fluent`;
}

function renderStats() {
  renderMap();
  typingStorage.stats(state);
  const checks = state.checks;
  const missesOnChecks = checks.filter(ms => ms < 0).length;
  const times = checks.filter(ms => ms > 0);
  const pace = times.length ? ` · ${Math.round(times.reduce((a, b) => a + b) / times.length)} ms per correct key` : '';
  document.querySelector('#benchmark').textContent = checks.length
    ? `Last ${checks.length} random ${checks.length === 1 ? 'check' : 'checks'} · ${accuracy(checks.length, missesOnChecks)} first try${pace}`
    : 'Random checks measure first-try accuracy without favoring weak keys.';
  const table = document.querySelector('#stats table');
  const body = table.tBodies[0];
  body.replaceChildren();
  const rows = Object.entries(state.stats);
  rows.sort(([, a], [, b]) => b.misses / b.attempts - a.misses / a.attempts);
  let attempts = 0;
  let misses = 0;
  for (const [char, record] of rows) {
    attempts += record.attempts;
    misses += record.misses;
    const row = body.insertRow();
    row.insertCell().textContent = keyName(char);
    row.insertCell().textContent = record.attempts;
    row.insertCell().textContent = record.misses;
    row.insertCell().textContent = accuracy(record.attempts, record.misses);
    row.insertCell().textContent = timing(record);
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
  draft = new Set(state.enabled);
  adaptiveToggle.checked = state.adaptive;
  goal.value = state.goalWpm;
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
goal.oninput = updatePicker;
apply.onclick = () => {
  const changed = draft.size !== state.enabled.length || [...state.enabled].some(char => !draft.has(char)) ||
    state.adaptive !== adaptiveToggle.checked || state.goalWpm !== goal.valueAsNumber;
  if (changed) {
    state.enabled = [...draft].join('');
    state.adaptive = adaptiveToggle.checked;
    state.goalWpm = goal.valueAsNumber;
    typingStorage.save(state);
    newLine();
  }
  dialog.close();
};

newLine();
typingStorage.watch(next => {
  const changed = state.enabled !== next.enabled || state.adaptive !== next.adaptive || state.goalWpm !== next.goalWpm;
  state = next;
  if (changed) {
    newLine();
    if (dialog.open) prepareSettings();
  }
  if (dialog.open && !document.querySelector('#stats').hidden) renderStats();
});
setupPractice({ prepare: prepareSettings, renderStats, onText: type });
