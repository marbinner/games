const $ = selector => document.querySelector(selector);
const math = new URLSearchParams(location.search).get('mode') === 'math';
const mode = math ? 'math' : 'keys';
const title = math ? 'Falling math' : 'Falling keys';
const typing = $('#typing');
const field = $('#field');
const promptLine = $('#prompt');
const dialog = $('dialog');
const menu = $('#menu');
const play = $('#play');
const secondary = $('#secondary');
const practiceKeys = math ? null : typingStorage.load(() => {}).enabled;
const keySets = { practice: practiceKeys, letters: KeyFluency.groups.Lowercase, numbers: KeyFluency.groups.Numbers };
const prefix = 'falling.' + mode + '.';
document.title = title;
// Keep the floor above keyboards that overlay the layout viewport.
function fitScreen() {
  if (window.visualViewport?.scale === 1) document.body.style.height = visualViewport.height + 'px';
}
window.visualViewport?.addEventListener('resize', fitScreen);
fitScreen();
$('#' + mode).setAttribute('aria-current', 'page');
$('#drills').hidden = !math;
$('#characters').hidden = math;
if (math) {
  document.body.classList.add('math');
  $('#classic').href = 'math.html';
  typing.inputMode = 'numeric';
  typing.setAttribute('aria-label', 'Type an answer');
}
$('#rules').textContent = (math
  ? 'Type the answer to any tile. Use Backspace to edit. '
  : 'Type any key you see. ␣ means space. ') +
  'A mistake resets your streak. Lose a life when a tile hits the floor. Rounds leave practice stats unchanged.';

function read(name) {
  try { return localStorage.getItem(prefix + name); } catch { return null; }
}
function save(name, value) {
  try { localStorage.setItem(prefix + name, value); } catch { /* Allow private play. */ }
}

function preference(name, options) {
  const value = read(name);
  return options.includes(value) ? value : options[0];
}
let pace = preference('pace', ['normal', 'relaxed', 'fast']);
let drill = math ? Falling.drillName(Falling.selected(read('drill') || 'double')) || 'double'
  : preference('drill', Object.keys(keySets));
let round;
let running = false;
let lastFrame;
let frame;
let feedbackTimer;
const nodes = new Map();
const colors = ['#ffc178', '#9ecbff', '#85e2c0', '#c6aeff', '#ff9eac', '#f5df79', '#79e1ea'];

function unused(options, property) {
  const used = [...nodes.values()].map(node => node.dataset[property]);
  const available = options.filter(value => !used.includes(value));
  return available[Math.floor(Math.random() * available.length)];
}

function newRound() {
  running = false;
  round = Falling.create({ keys: keySets[drill], drill, pace });
  field.replaceChildren();
  nodes.clear();
  document.body.classList.remove('running');
  menu.title = 'Settings (Esc)';
  menu.querySelector('span').textContent = 'Settings';
  draw();
  updateHud();
  typing.focus({ preventScroll: true });
}

function draw() {
  for (const tile of round.tiles) {
    let node = nodes.get(tile);
    if (!node) {
      node = document.createElement('div');
      node.className = 'tile';
      node.dataset.color = math ? unused(colors, 'color') : colors[tile.lane];
      node.style.setProperty('--color', node.dataset.color);
      if (math) node.dataset.tilt = unused(['-6', '-3', '3', '6'], 'tilt');
      node.style.left = (tile.lane + .5) * 100 / (math ? 3 : 5) + '%';
      node.textContent = tile.label;
      nodes.set(tile, node);
      field.append(node);
    }
    node.style.top = (100 * tile.y) + '%';
    if (math) {
      // Level each tile at the boundaries so its edge meets the floor on time.
      const tilt = Number(node.dataset.tilt) * Math.min(1, tile.y * 20, (1 - tile.y) * 6);
      node.style.setProperty('--tilt', tilt + 'deg');
    }
    node.style.setProperty('--trail', Math.max(0, Math.min(1, (tile.y - .05) * 6)));
    node.classList.toggle('faded', !!round.input && !tile.answer.startsWith(round.input));
  }
}

function removeTile(tile, landed) {
  const node = nodes.get(tile);
  if (!node) return;
  nodes.delete(tile);
  if (landed) {
    node.style.top = '100%';
    if (math) node.textContent = tile.answer;
  }
  node.className = 'tile ' + (landed ? 'landed' : 'hit');
  setTimeout(() => node.remove(), landed ? 750 : 250);
}

function updateHud(wrong) {
  $('#score').textContent = round.score;
  $('#streak').textContent = round.streak;
  const lives = 3 - round.misses.length;
  $('#lives').setAttribute('aria-label', lives + (lives === 1 ? ' life' : ' lives'));
  [...$('#lives').children].forEach((heart, i) => heart.classList.toggle('lost', i >= lives));
  clearTimeout(feedbackTimer);
  promptLine.classList.toggle('wrong', !!wrong);
  if (!running) {
    promptLine.textContent = math ? 'Type any answer to start' : 'Type any falling key to start';
  } else {
    promptLine.textContent = wrong === ' ' ? '␣' : wrong || round.input || '';
    if (wrong) feedbackTimer = setTimeout(() => updateHud(), 320);
  }
}

function advance(now) {
  const landed = round.advance(now - lastFrame);
  lastFrame = now;
  for (const tile of landed) removeTile(tile, true);
  if (landed.length) {
    $('#sky').animate([{ opacity: .65 }, { opacity: 1 }], 180);
    updateHud();
  }
  draw();
  if (round.over) showMenu(true);
}

function tick() {
  advance(performance.now());
  if (running) frame = requestAnimationFrame(tick);
}

function start() {
  if (dialog.open) dialog.close();
  typing.focus({ preventScroll: true });
  running = true;
  document.body.classList.add('running');
  menu.title = 'Pause (Esc)';
  menu.querySelector('span').textContent = 'Pause';
  lastFrame = performance.now();
  updateHud();
  frame = requestAnimationFrame(tick);
}

function enter(char) {
  if (dialog.open || (math && !/^[0-9]$/.test(char))) return;
  if (!running) start();
  advance(performance.now());
  if (round.over) return;
  const result = round.type(char);
  if (result?.hit) removeTile(result.hit, false);
  updateHud(result?.wrong);
  draw();
}

function backspace() {
  if (math && running) {
    round.input = round.input.slice(0, -1);
    updateHud();
    draw();
  }
}

typing.addEventListener('beforeinput', event => {
  if (event.inputType === 'deleteContentBackward') {
    event.preventDefault();
    backspace();
  }
});
typing.addEventListener('input', event => {
  if (event.isComposing) return;
  const text = typing.value;
  typing.value = '';
  if (event.inputType !== 'insertFromPaste') for (const char of text) enter(char);
});
document.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.repeat && event.key !== 'Backspace') {
    event.preventDefault();
    return;
  }
  if (dialog.open) {
    if (event.key === 'Enter' && event.target.tagName !== 'BUTTON') {
      event.preventDefault();
      play.click();
    }
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    showMenu();
  } else if (event.key === 'Backspace') {
    event.preventDefault();
    backspace();
  } else if (event.target === document.body && event.key.length === 1) {
    typing.focus();
  }
});

const boxes = [...document.querySelectorAll('#drills input')];
const toggleAll = $('#toggle-all');
function choice(name) {
  if (math && name === 'drill') return Falling.drillName(boxes.filter(b => b.checked).map(b => b.value));
  return $(`input[name="${name}"]:checked`).value;
}
const changed = () => choice('drill') !== drill || choice('pace') !== pace;
function updateAction() {
  toggleAll.textContent = boxes.every(b => b.checked) ? 'Clear all' : 'Select all';
  play.disabled = !choice('drill');
  play.textContent = round.over ? 'Play again' : running ? (changed() ? 'Restart' : 'Resume') : 'Play';
  if ($('#results').hidden) secondary.textContent = running && !round.over && !changed() ? 'Restart' : 'Cancel';
}
dialog.onchange = updateAction;
toggleAll.onclick = () => {
  const select = !boxes.every(b => b.checked);
  for (const box of boxes) box.checked = select;
  updateAction();
};

function showMenu(results = false) {
  cancelAnimationFrame(frame);
  if (results) running = false;
  $('#heading').textContent = results ? 'Round over' : running ? 'Paused' : title;
  $('#settings').hidden = results;
  $('#results').hidden = !results;
  $(`input[name="pace"][value="${pace}"]`).checked = true;
  if (math) {
    const selected = Falling.selected(drill);
    for (const box of boxes) box.checked = selected.includes(box.value);
  } else {
    $(`input[name="drill"][value="${drill}"]`).checked = true;
  }
  if (results) {
    const name = 'best.' + drill + '.' + pace;
    const best = Math.max(round.score, Number(read(name)) || 0);
    save(name, best);
    $('#total').textContent = round.score;
    $('#longest').textContent = round.longest;
    $('#best').textContent = best;
    $('#missed').replaceChildren(...round.misses.map(tile => {
      const entry = document.createElement('span');
      entry.textContent = math ? tile.label + ' = ' + tile.answer : tile.label;
      return entry;
    }));
    secondary.textContent = 'Settings';
  }
  updateAction();
  dialog.showModal();
  play.focus({ preventScroll: true });
}

function dismiss() {
  if (round.over && $('#results').hidden) return showMenu(true);
  dialog.close();
  if (round.over) newRound();
  else if (running) start();
  else typing.focus({ preventScroll: true });
}

function restart() {
  pace = choice('pace');
  drill = choice('drill');
  save('pace', pace);
  save('drill', drill);
  dialog.close();
  newRound();
}

play.onclick = () => {
  if (changed() || round.over) restart();
  start();
};
secondary.onclick = () => {
  if (!$('#results').hidden) showMenu();
  else if (running && !round.over && !changed()) restart();
  else dismiss();
};
menu.onclick = () => showMenu();
dialog.oncancel = event => {
  event.preventDefault();
  dismiss();
};
function pause() {
  if (running && !dialog.open) showMenu();
}
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

newRound();
