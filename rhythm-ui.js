const $ = selector => document.querySelector(selector);
const audio = Soundtrack;
const panel = $('#panel');
const field = $('#notes');
const floor = $('#pads');
const start = $('#start');
const statusLine = $('#status');
const custom = typingStorage.load(() => {}).enabled;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 850px)');
const prefix = 'rhythm.';
function read(key) {
  try { return localStorage.getItem(prefix + key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(prefix + key, value); } catch { /* Session only. */ }
}

let track = Tracks.find(t => t.id === read('track')) || Tracks[0];
let level, layout, notes, game, playback, buffer;
let mode = 'idle';
let request = 0;
let frame;
let pausedAt = 0;
let feedbackUntil = 0;
const records = new Map();
const pads = [];
const lights = [];
const rules = [];
const spectrum = [];
const visible = new Map();
const keyName = key => key === ' ' ? '␣' : layout === 'pads' ? key.toUpperCase() : key;
const recordKey = () => ['best',track.id,level,layout,layout === 'custom' ? custom : ''].join('.');
const best = () => Math.max(0, Number(read(recordKey())) || 0);
const ui = {
  score: $('#score'), combo: $('#combo'), accuracy: $('#accuracy'), count: $('#count'),
  meter: $('.meter div'), lines: $('#lines'), board: $('#board'),
};
const label = text => { statusLine.textContent = text; delete statusLine.dataset.grade; };

function make(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text != null) el.textContent = text;
  parent.append(el);
  return el;
}

for (const song of Tracks) {
  const row = make($('#songs'), 'div', 'song');
  const pick = make(row, 'button', 'pick');
  pick.innerHTML = '<svg class="art" aria-hidden="true"><use href="#art-' + song.id + '"/></svg>';
  const info = make(pick, 'span', '');
  make(info, 'strong', '', song.title);
  const seconds = Math.round(song.bars * 240 / song.bpm + 2.5);
  make(info, 'small', '', song.genre + ' · ' + song.bpm + ' BPM · ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0'));
  const listen = make(row, 'button', 'preview');
  listen.innerHTML = '<svg><use/></svg>';
  listen.title = 'Preview ' + song.title;
  pick.onclick = () => select(song);
  listen.onclick = () => {
    if (track === song && (mode === 'preview' || mode === 'loading')) return select(song);
    select(song);
    begin(true);
  };
  records.set(song, {pick,listen});
}
function updateButtons() {
  for (const [song, {pick, listen}] of records) {
    const active = song === track && mode === 'preview';
    pick.setAttribute('aria-pressed', track === song);
    listen.setAttribute('aria-pressed', active);
    listen.setAttribute('aria-label', (active ? 'Stop ' : 'Preview ') + song.title);
    listen.querySelector('use').setAttribute('href', active ? '#pause-icon' : '#play-icon');
  }
  start.disabled = mode === 'loading';
  start.querySelector('span').textContent = start.disabled ? 'Loading…' : 'Start track';
}

for (let i = 0; i < 4; i++) {
  const lane = make(floor, 'div', 'lane');
  lane.dataset.lane = i;
  lights.push(make(lane,'i',''));
  const pad = make(floor, 'button', 'pad');
  pad.dataset.lane = i;
  pad.setAttribute('aria-label', 'Lane ' + (i+1));
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.button === 0) press(null, i, e.timeStamp);
  });
  pad.addEventListener('click', e => { if (e.detail === 0) press(null, i, e.timeStamp); });
  pads.push(pad);
}
for (let i=0; i<9; i++) rules.push(make(ui.lines,'div','rule'));
for (const side of ['left','right']) {
  const strip = make(ui.board,'div','spectrum ' + side);
  spectrum.push(Array.from({length: 28}, () => make(strip,'i','')));
}

function visualize() {
  if (!wide.matches || reduced.matches) return;
  const bins = audio.spectrum();
  for (let i = 0; i < spectrum[0].length; i++) {
    const value = bins[Math.round(1.23 ** i)] / 255;
    for (const strip of spectrum) strip[i].style.transform = 'scaleY(' + (.025 + value ** 2) + ')';
  }
}

function clearBoard() {
  field.replaceChildren();
  visible.clear();
  for (const [i,pad] of pads.entries()) pad.textContent = layout === 'pads' ? keyName(Rhythm.pads[i]) : '·';
}
function drawNote(note, fraction, height) {
  let node = visible.get(note);
  if (!node) {
    node = make(field, 'div','note',keyName(note.key));
    node.dataset.lane = note.lane;
    visible.set(note,node);
  }
  node.style.transform = 'translateY(' + fraction * height + 'px)';
}
function lines(time) {
  const beat = time * track.bpm / 60;
  const distance = 60 / track.bpm / Rhythm.travel[level];
  ui.board.style.setProperty('--pulse', Math.exp(-6 * (beat - Math.floor(beat))));
  for (const [i,line] of rules.entries()) {
    const n = Math.ceil(beat) + i;
    const y = 1 - (n-beat)*distance;
    line.hidden = y < 0;
    if (y < 0) continue;
    line.style.top = (100 * y) + '%';
    line.classList.toggle('bar', n % 4 === 0);
  }
}
function render(time, next) {
  const height = floor.clientHeight;
  lines(time);
  for (const [note, node] of visible) {
    if (note.index < next) {
      node.remove();
      visible.delete(note);
    }
  }
  const travel = Rhythm.travel[level];
  for (let i = next; i < notes.length && notes[i].time <= time + travel; i++) {
    const note = notes[i];
    drawNote(note, 1 - (note.time - time) / travel, height);
  }
}
function demo() {
  clearBoard();
  lines(.17);
  const compact = matchMedia('(max-width: 760px)').matches;
  const height = floor.clientHeight;
  const shown = new Set();
  for (const note of notes) {
    if (!shown.has(note.lane)) {
      drawNote(note, compact ? .72 - shown.size*.18 : .83 - shown.size*.22, height);
      shown.add(note.lane);
      if (shown.size === 4) break;
    }
  }
}
new ResizeObserver(() => { if (mode === 'idle') demo(); }).observe(floor);

function select(song) {
  request++;
  cancelAnimationFrame(frame);
  audio.stop();
  mode = 'idle';
  track = song;
  save('track',track.id);
  level = $('input[name="level"]:checked').value;
  layout = $('input[name="layout"]:checked').value;
  notes = Rhythm.chart(track,level,layout,custom);
  notes.forEach((n,i) => n.index = i);
  document.body.classList.remove('playing');
  $('#live').hidden = true;
  ui.count.hidden = true;
  label(layout === 'custom' ? 'Use your practice keys. ␣ means space.' :
    matchMedia('(pointer: coarse)').matches ? 'Tap each pad when the note reaches the line.' :
    'Press each key when it reaches the line.');
  $('#record').textContent = notes.length + ' notes · ' + (best() ? 'Best ' + best().toLocaleString() : 'No score yet');
  updateButtons();
  demo();
}

function scores() {
  ui.score.textContent = game.score.toLocaleString();
  ui.combo.textContent = game.combo + '×';
  ui.accuracy.textContent = game.next ? game.accuracy().toFixed(1) + '%' : '—';
}
function pulse(lane, hit) {
  const pad = pads[lane];
  pad.classList.add('down');
  clearTimeout(pad.release);
  pad.release = setTimeout(() => pad.classList.remove('down'), 85);
  if (reduced.matches) return;
  lights[lane].animate([{opacity:hit ? .53 : .24},{opacity:0}], {duration:240,easing:'ease-out'});
  if (!hit) return;
  for(let i=0;i<8;i++) {
    const spark = make(floor, 'i', 'spark');
    spark.dataset.lane = lane;
    const angle = (i+1)*Math.PI/9;
    const length = 55 + 62*Math.random();
    const path = 'translate(' + (Math.cos(angle)*length) + 'px,' + (-Math.sin(angle)*length) + 'px)';
    spark.animate([{opacity:1},{opacity:0,transform:path+' rotate(135deg)'}],
      {duration:320,easing:'ease-out'}).onfinish = () => spark.remove();
  }
}
function feedback(result, time) {
  if (!result) return;
  const {kind, delta} = result;
  const messages = { wrong:'Wrong key', early:'Too early', missed:'Miss', perfect:'Perfect', good:'Good', close:'OK' };
  const timing = delta == null || kind === 'perfect' ? '' : ' · ' + Math.round(Math.abs(delta)*1000) + ' ms ' + (delta < 0 ? 'early' : 'late');
  statusLine.dataset.grade = kind;
  statusLine.textContent = messages[kind] + timing;
  feedbackUntil = time + .55;
  scores();
}
function press(key, lane, stamp) {
  if (panel.open || mode === 'loading') return;
  if (mode !== 'playing') {
    const i = lane ?? Rhythm.pads.indexOf(key);
    if (i < 0) return;
    audio.unlock();
    pulse(i,true);
    audio.tap(notes[i].pitch,'perfect');
    return;
  }
  const time = audio.time(stamp);
  const index = lane ?? (layout === 'pads' ? Rhythm.pads.indexOf(key) : game.notes[game.next]?.lane);
  if (time < playback.position - .16 || game.next === notes.length) {
    if (index >= 0) pulse(index, false);
    return;
  }
  const result = game.press(time,key,lane);
  if (!result) return;
  const target = result.note?.lane ?? index;
  if (target >= 0) pulse(target, !!result.note);
  audio.tap(result.note?.pitch, result.kind);
  feedback(result,time);
  render(time,game.next);
}

function tick() {
  const time = audio.time();
  if (time >= playback.end) return mode === 'preview' ? select(track) : finish();
  if (mode === 'preview') {
    while (notes[playback.next]?.time <= time) pulse(notes[playback.next++].lane, false);
    render(time, playback.next);
  } else {
    const remaining = Math.ceil((playback.position - time) / playback.beat);
    ui.count.hidden = remaining <= 0;
    if (remaining > 0) ui.count.textContent = Math.min(4,remaining);
    feedback(game.advance(time), time);
    if (time > feedbackUntil && statusLine.textContent) label('');
    render(time,game.next);
    visualize();
    ui.meter.style.transform = 'scaleX(' + Math.max(0,time/playback.end) + ')';
  }
  frame = requestAnimationFrame(tick);
}

async function begin(preview) {
  const id = ++request;
  cancelAnimationFrame(frame);
  audio.stop();
  mode = 'loading';
  updateButtons();
  label('Loading ' + track.title + '…');
  try {
    const decoded = await audio.load(track);
    if (id !== request) return;
    buffer = decoded;
    if (document.hidden) return select(track);
    if (preview) {
      mode = 'preview';
      clearBoard();
      const position = track.preview * 60 / track.bpm;
      playback = audio.play(track, buffer, position, true);
      playback.next = notes.findIndex(note => note.time >= position);
      updateButtons();
      label('Preview · ' + track.title);
      tick();
    } else {
      play(0);
    }
  } catch (err) {
    if (id !== request) return;
    select(track);
    label('Audio unavailable. Check your connection and try again.');
    console.error(err);
  }
}
function play(position) {
  if (panel.open) panel.close();
  document.activeElement.blur();
  if (!position) game = Rhythm.round(notes, level);
  mode = 'playing';
  document.body.classList.add('playing');
  $('#live').hidden = false;
  $('.now use').setAttribute('href','#art-'+track.id);
  $('.now strong').textContent = track.title;
  $('.now small').textContent = track.bpm + ' BPM · ' + level[0].toUpperCase()+level.slice(1);
  clearBoard();
  scores();
  label('Hit the keys on the line');
  feedbackUntil = position;
  playback = audio.play(track, buffer, position);
  tick();
}
function pause() {
  if (mode !== 'playing') return;
  pausedAt = Math.max(playback.position, audio.time());
  if (pausedAt >= playback.end - .08) return finish();
  cancelAnimationFrame(frame);
  audio.stop();
  mode = 'paused';
  openPanel('Paused');
}
function finish() {
  cancelAnimationFrame(frame);
  audio.stop();
  game.advance(Infinity);
  scores();
  ui.meter.style.transform = 'scaleX(1)';
  mode = 'results';
  const high = game.score > best();
  if (high) save(recordKey(),game.score);
  $('#summary').textContent = game.score.toLocaleString() + ' pts';
  const rows = $('#breakdown');
  rows.replaceChildren();
  for (const [name,value] of Object.entries({
    'Accuracy':game.accuracy().toFixed(1)+'%', 'Top combo':game.best+'×',
    'Perfect':game.perfect,'Good':game.good,'OK':game.close,'Missed':game.missed,
    'Extra keys':game.faults,'Personal best':best().toLocaleString(),
  })) {
    make(rows,'span','',name);
    make(rows,'b','',value);
  }
  const hits = game.next-game.missed;
  const drift = Math.round(1000*game.drift/hits);
  $('#timing').textContent = hits ? 'Average timing · ' + (drift ? Math.abs(drift)+' ms '+(drift<0?'early':'late') : 'On beat') : '';
  openPanel(high ? 'New personal best' : 'Track complete');
}
function openPanel(title) {
  $('#heading').textContent = title;
  $('#mix').hidden = mode === 'results';
  $('#results').hidden = mode !== 'results';
  $('#leave').hidden = mode === 'idle';
  $('#restart').hidden = mode !== 'paused';
  $('#go').textContent = mode === 'paused' ? 'Resume' : mode === 'results' ? 'Play again' : 'Done';
  panel.showModal();
  $('#go').focus();
}
function go() {
  panel.close();
  if (mode === 'paused' || mode === 'results') {
    audio.unlock();
    play(mode === 'paused' ? pausedAt : 0);
  }
}
function leave() {
  panel.close();
  select(track);
}
$('#go').onclick = go;
$('#leave').onclick = leave;
$('#restart').onclick = () => { audio.unlock(); play(0); };
panel.oncancel = e => { e.preventDefault(); mode === 'results' ? leave() : go(); };
$('#pause').onclick = pause;
$('#sound').onclick = () => {
  if (mode !== 'idle') select(track);
  openPanel('Sound & timing');
};
function setSound(key,value) {
  const slider = $('#'+key);
  slider.value = value;
  audio.settings[key] = slider.valueAsNumber;
  $('output[for="'+key+'"]').textContent = slider.value + (key === 'offset' ? ' ms' : '%');
  audio.mix();
}
for (const [key,value] of Object.entries(audio.defaults)) {
  setSound(key, read(key) ?? value);
  $('#'+key).oninput = e => { setSound(key,e.target.value); save(key,e.target.value); };
  $('#'+key).onchange = () => { audio.unlock(); audio.tap(76,'perfect'); };
}
$('#reset').onclick = () => {
  for (const [key,value] of Object.entries(audio.defaults)) { setSound(key,value); save(key,value); }
};
for (const input of document.querySelectorAll('#picker input')) {
  if (read(input.name) === input.value) input.checked = true;
  input.onchange = () => { save(input.name,input.value); select(track); };
}
start.onclick = () => begin(false);
document.addEventListener('keydown',e => {
  if (e.isComposing || e.repeat || panel.open || e.metaKey || ((e.ctrlKey || e.altKey) && !e.getModifierState('AltGraph'))) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (mode === 'playing') pause();
    else if (mode !== 'idle') select(track);
    else $('#sound').click();
  } else if (e.key === 'Enter' && mode !== 'playing' && !e.target.closest('#sound, #back, .preview, .pad')) {
    e.preventDefault();
    start.click();
  } else if (e.key.length === 1 && !(e.key === ' ' && e.target.closest('button,a,input'))) {
    e.preventDefault();
    press(layout === 'custom' ? e.key : e.key.toLowerCase(), null, e.timeStamp);
  }
});
function hide() {
  if (mode === 'playing') pause();
  else if (mode === 'preview' || mode === 'loading') select(track);
}
window.addEventListener('blur',hide);
document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
select(track);
