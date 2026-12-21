const drills = {
  mul11: { group: 'Multiplication', digits: [1, 1], example: '7 × 8' },
  mul12: { group: 'Multiplication', digits: [1, 2], example: '7 × 38' },
  add11: { group: 'Addition', digits: [1, 1], example: '7 + 8' },
  add12: { group: 'Addition', digits: [1, 2], example: '7 + 38' },
  add22: { group: 'Addition', digits: [2, 2], example: '24 + 38' },
  dot11: { group: 'Inner product', digits: [1, 1], example: '(3,7) · (4,2)' },
  dot12: { group: 'Inner product', digits: [1, 2], example: '(3,7) · (14,32)' },
};
const defaults = ['mul11', 'mul12'];
const problem = document.querySelector('#problem');
const next = document.querySelector('#next');
const previous = document.querySelector('#previous');
const answer = document.querySelector('#answer');
const solution = document.querySelector('#solution');
const typing = document.querySelector('#typing');
const dialog = document.querySelector('dialog');
const adaptiveToggle = document.querySelector('#adaptive');
const apply = document.querySelector('#apply');

let state = { enabled: defaults, adaptive: true, stats: {}, reviews: [], solved: 0 };

function randomOperand(digits) {
  return digits === 1 ? 1 + Math.floor(Math.random() * 9) : 10 + Math.floor(Math.random() * 90);
}

function generate(id) {
  const [left, right] = drills[id].digits;
  const size = id.startsWith('dot') ? 2 : 1;
  return {
    id,
    left: Array.from({ length: size }, () => randomOperand(left)),
    right: Array.from({ length: size }, () => randomOperand(right)),
  };
}

function result(task) {
  if (task.id.startsWith('add')) return task.left[0] + task.right[0];
  return task.left.reduce((sum, n, i) => sum + n * task.right[i], 0);
}

function operator(task) {
  if (task.id.startsWith('dot')) return '·';
  return task.id.startsWith('add') ? '+' : '×';
}

function explanation(task) {
  const [a, b] = task.left;
  const [c, d] = task.right;
  const op = operator(task);
  let work = `${a} ${op} ${c}`;
  if (op === '·') {
    work = `${a} × ${c} + ${b} × ${d}`;
  } else if (c > 10 && c % 10) {
    const ones = c % 10;
    work = `${a} ${op} ${c - ones} + ${op === '×' ? a + ' × ' : ''}${ones}`;
  }
  return work + ' = ' + result(task);
}

function sameProblem(a, b) {
  return a.id === b.id && String(a.left) === String(b.left) && String(a.right) === String(b.right);
}

let current;
let upcoming;
let problemId;
function draw(exclude) {
  const allowed = task => !exclude || !sameProblem(task, exclude);
  if (state.adaptive) {
    const due = state.reviews.find(task =>
      task.due <= state.solved + (exclude ? 1 : 0) && state.enabled.includes(task.id) && allowed(task));
    if (due) return due;
  }
  const id = state.enabled[Math.floor(Math.random() * state.enabled.length)];
  let task = generate(id);
  // Avoid duplicate neighbors and leave a gap before a scheduled review.
  for (let i = 0; i < 12; i++) {
    if (allowed(task) && (!state.adaptive || !state.reviews.some(item => sameProblem(item, task)))) break;
    task = generate(id);
  }
  return task;
}

function operand(numbers) {
  const node = document.createElement('span');
  if (numbers.length === 1) {
    node.textContent = numbers[0];
  } else {
    node.className = 'vector';
    for (const value of numbers) {
      const entry = document.createElement('span');
      entry.textContent = value;
      node.append(entry);
    }
  }
  return node;
}

function display(node, task) {
  const op = document.createElement('span');
  op.className = 'operator';
  op.textContent = operator(task);
  node.replaceChildren(operand(task.left), op, operand(task.right));
  const description = { '·': 'dot', '×': 'times', '+': 'plus' }[op.textContent];
  node.setAttribute('aria-label', task.left.join(', ') + ' ' + description + ' ' + task.right.join(', '));
}

// Only time an active problem. Opening settings or leaving the tab pauses it.
let elapsed = 0;
let started = null;
function pause() {
  if (started !== null) elapsed += performance.now() - started;
  started = null;
}
function resume() {
  if (started === null && !document.hidden && !dialog.open) started = performance.now();
}
window.addEventListener('blur', pause);
window.addEventListener('focus', resume);
typing.addEventListener('focus', resume);
document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());

let missed = false;
let attempts = 0;
let misses = 0;
const durations = [];

function percent(total, wrong) {
  return total ? Math.round(100 * (total - wrong) / total) + '%' : '—';
}

function showProblem(task) {
  current = task;
  problemId = crypto.randomUUID();
  upcoming = draw(current);
  display(problem, current);
  display(next, upcoming);
  missed = false;
  answer.textContent = '';
  answer.classList.remove('wrong');
  solution.hidden = true;
  elapsed = 0;
  started = null;
  resume();
}

function record(correct, reveal = false) {
  const time = Math.round(elapsed + (started === null ? 0 : performance.now() - started));
  const { id, left, right } = current;
  const event = {
    id: crypto.randomUUID(), problem_id: problemId, timestamp: new Date().toISOString(),
    type: reveal ? 'reveal' : 'answer', problem: { id, left, right },
    answer: reveal ? null : answer.textContent, correct, time_ms: time,
    first_attempt: !missed, hint_used: reveal || !solution.hidden,
    selection: current.due === undefined ? 'random' : 'review',
    adaptive: state.adaptive, schedule_review: false,
  };
  const stats = state.stats[current.id] ??= { attempts: 0, misses: 0, solved: 0, time: 0 };
  if (!missed) {
    stats.attempts++;
    attempts++;
    if (!correct) {
      missed = true;
      stats.misses++;
      misses++;
    }
    document.querySelector('#accuracy').textContent = percent(attempts, misses);
  }
  if (!correct) {
    progress.save(state, event);
    return;
  }

  pause();
  const slow = stats.solved >= 5 && time > 1.5 * stats.time / stats.solved;
  stats.time += time;
  stats.solved++;
  state.solved++;
  state.reviews = state.reviews.filter(item => !sameProblem(item, current));
  if (state.adaptive && (missed || slow)) {
    event.schedule_review = true;
    state.reviews.push({ ...current, due: state.solved + 3 });
    if (state.reviews.length > 50) state.reviews.shift();
  }
  progress.save(state, event);

  durations.push(elapsed);
  if (durations.length > 10) durations.shift();
  const total = durations.reduce((sum, time) => sum + time, 0);
  document.querySelector('#pace').textContent = (60000 * durations.length / Math.max(1, total)).toFixed(1);
  display(previous, current);
  previous.append('= ' + result(current));
  showProblem(upcoming);
}

function checkAnswer() {
  if (!answer.textContent) return;
  const correct = answer.textContent === String(result(current));
  answer.classList.toggle('wrong', !correct);
  record(correct);
}

function typeDigit(char) {
  if (!/^[0-9]$/.test(char)) return;
  if (answer.classList.contains('wrong')) answer.textContent = '';
  answer.classList.remove('wrong');
  answer.textContent += char;
  if (answer.textContent.length >= String(result(current)).length) checkAnswer();
}

function backspace() {
  answer.classList.remove('wrong');
  answer.textContent = answer.textContent.slice(0, -1);
}

function reveal() {
  record(false, true);
  solution.textContent = explanation(current);
  solution.hidden = false;
  answer.textContent = '';
  answer.classList.remove('wrong');
  typing.focus();
}

function handleKey(event) {
  if (event.key === 'Backspace') backspace();
  else if (event.key === 'Enter') checkAnswer();
  else if (event.key === ' ' || event.key === '?') reveal();
  else return;
  event.preventDefault();
}

typing.addEventListener('beforeinput', event => {
  if (event.inputType === 'deleteContentBackward') {
    event.preventDefault();
    backspace();
  }
});
document.querySelector('#reveal').onclick = reveal;

let draft;
const groups = [];
for (const name of new Set(Object.values(drills).map(drill => drill.group))) {
  const ids = Object.keys(drills).filter(id => drills[id].group === name);
  const section = document.createElement('section');
  const label = document.createElement('label');
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  label.append(toggle, name);
  toggle.onchange = () => {
    for (const id of ids) {
      if (toggle.checked) draft.add(id);
      else draft.delete(id);
    }
    updatePicker();
  };
  const choices = document.createElement('div');
  choices.className = 'choices';
  for (const id of ids) {
    const button = document.createElement('button');
    const example = document.createElement('span');
    const drill = drills[id];
    const size = drill.digits.join(' × ') + ' digits';
    button.id = id;
    button.setAttribute('aria-label', name + ' ' + size);
    example.textContent = drill.example;
    button.append(size, example);
    button.onclick = () => {
      if (!draft.delete(id)) draft.add(id);
      updatePicker();
    };
    choices.append(button);
  }
  groups.push({ toggle, ids });
  section.append(label, choices);
  document.querySelector('#exercises').append(section);
}

function updatePicker() {
  for (const { toggle, ids } of groups) {
    toggle.checked = ids.every(id => draft.has(id));
    toggle.indeterminate = !toggle.checked && ids.some(id => draft.has(id));
    for (const id of ids) document.getElementById(id).setAttribute('aria-pressed', draft.has(id));
  }
  apply.disabled = !draft.size;
}

function prepareSettings() {
  pause();
  draft = new Set(state.enabled);
  adaptiveToggle.checked = state.adaptive;
  updatePicker();
}

document.querySelector('#defaults').onclick = () => {
  draft = new Set(defaults);
  adaptiveToggle.checked = true;
  updatePicker();
};
document.querySelector('#clear').onclick = () => {
  draft.clear();
  updatePicker();
};
apply.onclick = () => {
  const changed = draft.size !== state.enabled.length || state.enabled.some(id => !draft.has(id));
  state.enabled = [...draft];
  state.adaptive = adaptiveToggle.checked;
  progress.save(state);
  if (changed) {
    previous.replaceChildren();
    showProblem(draw());
  }
  dialog.close();
};

function renderStats() {
  const body = document.querySelector('#stats tbody');
  body.replaceChildren();
  let total = 0;
  let wrong = 0;
  for (const [id, drill] of Object.entries(drills)) {
    const stats = state.stats[id];
    if (!stats) continue;
    total += stats.attempts;
    wrong += stats.misses;
    const row = body.insertRow();
    row.insertCell().textContent = drill.group + ' ' + drill.digits.join('×');
    row.insertCell().textContent = stats.attempts.toLocaleString();
    row.insertCell().textContent = percent(stats.attempts, stats.misses);
    row.insertCell().textContent = stats.solved ? (stats.time / stats.solved / 1000).toFixed(1) + 's' : '—';
  }
  document.querySelector('#summary').textContent = total
    ? `${state.solved.toLocaleString()} solved · ${percent(total, wrong)} first-try accuracy`
    : 'Solve a problem to see your progress by exercise.';
  document.querySelector('#stats table').hidden = !total;
}

async function start() {
  const saved = await progress.load();
  if (saved?.enabled?.length && saved.enabled.every(id => drills[id])) state = saved;
  showProblem(draw());
  setupPractice({ prepare: prepareSettings, renderStats, onText: typeDigit, onKey: handleKey });
}

start().catch(error => {
  console.error(error);
  progress.warn('Could not load progress. Check the local server and refresh.');
});
