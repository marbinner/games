const $ = selector => document.querySelector(selector);
const audio = Soundtrack;
const panel = $('#panel');
const library = $('#library');
const search = $('#find-song');
const allSongs = $('#all-songs');
const field = $('#notes');
const floor = $('#pads');
const start = $('#start');
const statusLine = $('#status');
const custom = typingStorage.load(() => {}).enabled;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 1050px)');
const prefix = 'rhythm.';
function read(key) {
  try { return localStorage.getItem(prefix + key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(prefix + key, value); } catch { /* Session only. */ }
}

let track = PianoScores.find(t => t.id === read('piano.track')) || PianoScores[0];
let level, layout, notes, game, playback, timeline;
let mode = 'idle';
let request = 0;
let frame;
let pausedAt = 0;
let boardHeight = 0;
let lastSpectrum = -Infinity;
const records = new Map();
const pads = [];
const lanes = [];
const bursts = [];
let cue;
const rules = [];
const spectrum = [];
const visible = new Map();
const keyName = key => key === ' ' ? '␣' : layout === 'custom' ? key : key.toUpperCase();
const recordKey = () => ['piano.timing.best',track.id,level,layout,layout === 'custom' ? custom : ''].join('.');
const best = () => Math.max(0, Number(read(recordKey())) || 0);
const ui = {
  score: $('#score'), combo: $('#combo'), accuracy: $('#accuracy'), count: $('#count'),
  meter: $('.meter div'), lines: $('#lines'), board: $('#board'),
  target: $('#target'), marker: $('#offset i'),
};
const label = text => {
  statusLine.textContent = text;
  delete statusLine.dataset.grade;
  ui.marker.hidden = true;
};

function make(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text != null) el.textContent = text;
  parent.append(el);
  return el;
}

for (const song of PianoScores) {
  const row = make($('#songs'), 'div', 'song');
  const pick = make(row, 'button', 'pick');
  pick.innerHTML = '<svg class="art" aria-hidden="true"><use href="#art-' + song.id + '"/></svg>';
  const info = make(pick, 'span', '');
  make(info, 'strong', '', song.title);
  const details = make(info, 'small', '');
  const playSong = make(row, 'button', 'play-song');
  playSong.innerHTML = '<svg><use href="#play-icon"/></svg>';
  playSong.title = 'Play ' + song.title;
  playSong.setAttribute('aria-label', playSong.title);
  pick.onclick = () => select(song);
  playSong.onclick = () => { select(song); begin(); };
  records.set(song, {row, pick, details});
}
// Build this view only when it is opened. It has no work to do in a round.
function normalize(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function filterLibrary() {
  const words = normalize(search.value).trim().split(/\s+/);
  for (const button of allSongs.children) {
    button.hidden = !words.every(word => button.dataset.search.includes(word));
  }
  $('#empty').hidden = !!allSongs.querySelector('button:not([hidden])');
  allSongs.scrollTop = 0;
}
$('#browse').onclick = () => {
  if (mode !== 'idle') select(track);
  if (!allSongs.childElementCount) {
    for (const [song, {pick}] of records) {
      const button = pick.cloneNode(true);
      button.className = 'library-song';
      button.removeAttribute('aria-pressed');
      button.querySelector('small').textContent = song.composer;
      button.dataset.search = normalize(song.title+' '+song.composer);
      button.onclick = () => {
        library.close();
        select(song);
        start.focus({preventScroll:true});
      };
      allSongs.append(button);
    }
  }
  const selected = allSongs.children[PianoScores.indexOf(track)];
  for (const button of allSongs.children) button.setAttribute('aria-current', button === selected);
  search.value = '';
  filterLibrary();
  library.showModal();
  selected.scrollIntoView({block:'nearest'});
};
search.oninput = filterLibrary;
search.onkeydown = e => {
  if (e.isComposing || e.repeat) return;
  const first = allSongs.querySelector('button:not([hidden])');
  if (e.key === 'Enter' && first) {
    e.preventDefault();
    e.stopPropagation();
    first.click();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    first?.focus();
  }
};
$('#close-library').onclick = () => library.close();

let listedLevel;
function updateButtons() {
  if (document.body.classList.contains('playing')) return;
  for (const [song, {pick, details}] of records) {
    if (pick.getAttribute('aria-pressed') !== String(track === song)) {
      pick.setAttribute('aria-pressed', track === song);
    }
    if (level === listedLevel) continue;
    const timing = Rhythm.timeline(song,level);
    const seconds = Math.round(timing.end);
    const bpm = timing.at(0).bpm + (song.tempos ? '–' + timing.at(timing.end).bpm : '');
    details.textContent = song.composer + ' · ' + bpm + ' BPM · ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
  }
  listedLevel = level;
  $('#position').textContent = (PianoScores.indexOf(track)+1) + ' / ' + PianoScores.length;
  revealTrack();
  start.disabled = mode === 'loading';
  start.querySelector('span').textContent = start.disabled ? 'Loading…' : 'Start track';
}

// Keep the selected song in view even when a resize changes the row heights.
function revealTrack() {
  const list = $('#songs');
  const {row} = records.get(track);
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }
}
new ResizeObserver(() => { if (mode === 'idle') revealTrack(); }).observe($('#songs'));

function setLane(el, lane) {
  el.dataset.lane = lane;
  el.style.setProperty('--lane', lane);
}
for (let i = 0; i < Rhythm.rows[0].length; i++) {
  const lane = make(floor, 'div', 'lane');
  setLane(lane, i);
  lanes.push(lane);
  make(lane,'i','');
  const burst = make(floor,'span','burst');
  setLane(burst, i);
  bursts.push(burst);
  const pad = make(floor, 'button', 'pad');
  setLane(pad, i);
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.button !== 0) return;
    // Before a round you can try individual keys. During a round the
    // entire column stays tappable, even on a small screen.
    if (mode === 'idle' && e.target.dataset.key) {
      const key = e.target.classList.contains('ready') ? cue.key : e.target.dataset.key;
      press(key, null, e.timeStamp);
    } else press(null, i, e.timeStamp);
  });
  pad.addEventListener('click', e => { if (e.detail === 0) press(null, i, e.timeStamp); });
  pads.push(pad);
}
for (let i=0; i<9; i++) rules.push(make(ui.lines,'div','rule'));
const glow = make(ui.lines,'div','beat-glow');
for (const side of ['left','right']) {
  const strip = make(ui.board,'canvas','spectrum ' + side);
  strip.width = 280;
  strip.height = 192;
  const context = strip.getContext('2d');
  context.fillStyle = side === 'left' ? '#86f7d4' : '#ff89b7';
  spectrum.push(context);
}

// The peripheral meters can update less often than the falling keys.
function visualize(now) {
  if (!wide.matches || reduced.matches || now - lastSpectrum < 40) return;
  lastSpectrum = now;
  const bins = audio.spectrum();
  for (const canvas of spectrum) {
    canvas.clearRect(0,0,280,192);
    for (let i = 0; i < 28; i++) {
      const half = 2 + 94 * (bins[Math.round(1.23 ** i)] / 255) ** 2;
      canvas.fillRect(i*10,96-half,6,half*2);
    }
  }
}

// Each column is one touch target. Its keycaps show the physical rows,
// including the selected case and punctuation in a custom practice set.
function keyboard() {
  const keys = new Set(notes.map(n => n.key));
  const rows = [...new Set(notes.map(n => n.row))].sort();
  $('.track').style.setProperty('--rows', rows.length);
  pads.forEach((pad, lane) => {
    pad.replaceChildren();
    pad.caps = [];
    const names = [];
    for (const row of rows) {
      const group = Rhythm.rows[row][lane];
      if (!group) continue;
      const choices = [...new Set(group + group.toUpperCase())].filter(k => keys.has(k));
      const key = choices[0] || group[0];
      const cap = make(pad, 'span', 'cap', keyName(key));
      cap.dataset.row = row;
      cap.dataset.key = key;
      cap.classList.toggle('inactive', !choices.length);
      pad.caps[row] = cap;
      names.push(...choices.map(keyName));
    }
    pad.disabled = !names.length;
    pad.setAttribute('aria-label', 'Column ' + (lane+1) + ' · ' + names.join(' '));
  });
}

function setTile(el, note) {
  setLane(el, note.lane);
  el.dataset.row = note.row;
  el.style.setProperty('--spacing', note.spacing ?? 1);
}
function highlight(note) {
  if (cue === note) return;
  if (cue) {
    const cap = pads[cue.lane].caps[cue.row];
    cap.classList.remove('ready');
    cap.textContent = keyName(cap.dataset.key);
    lanes[cue.lane].classList.remove('ready');
  }
  cue = note;
  ui.target.hidden = !cue;
  if (cue) {
    setTile(ui.target, note);
    const cap = pads[note.lane].caps[note.row];
    cap.textContent = keyName(note.key);
    cap.classList.add('ready');
    lanes[note.lane].dataset.row = note.row;
    lanes[note.lane].classList.add('ready');
  }
}
function clearBoard() {
  highlight();
  field.replaceChildren();
  visible.clear();
}
function drawNote(note, fraction, height, opacity = 1) {
  let node = visible.get(note);
  if (!node) {
    node = make(field, 'div','note',keyName(note.key));
    setTile(node, note);
    visible.set(note,node);
  }
  node.style.transform = 'translateY(' + fraction * height + 'px)';
  node.style.opacity = opacity;
}
function lines(time) {
  const {tick, bpm} = timeline.at(time);
  const pickup = track.pickup || 0;
  const beat = (tick - pickup) / 4;
  if (ui.board.dataset.bpm !== String(bpm)) {
    ui.board.dataset.bpm = bpm;
    $('.now small').textContent = bpm + ' BPM · ' + level[0].toUpperCase()+level.slice(1);
  }
  // Pulse only the background. The hit line stays bright on offbeats too.
  const intensity = Math.exp(-6 * (beat - Math.floor(beat)));
  glow.style.opacity = intensity;
  for (const [i,line] of rules.entries()) {
    const n = Math.ceil(beat) + i;
    const y = 1 - (timeline.seconds(n*4 + pickup)-time) / Rhythm.travel[level];
    if (line.hidden !== (y < 0)) line.hidden = y < 0;
    if (y < 0) continue;
    line.style.transform = 'translateY(' + y*boardHeight + 'px)';
    line.classList.toggle('bar', n % (track.beats || 4) === 0);
  }
}
function render(time, next) {
  lines(time);
  for (const [note, node] of visible) {
    if (note.index < next) {
      node.remove();
      visible.delete(note);
    }
  }
  const travel = Rhythm.travel[level];
  // A late tile may still be playable when the next strike is closer.
  let aim = next;
  while (notes[aim+1] && Math.abs(notes[aim+1].time-time) < Math.abs(notes[aim].time-time)) aim++;
  highlight(notes[aim]?.time <= time + travel ? notes[aim] : undefined);
  ui.target.classList.toggle('aligned', !!cue && Math.abs(cue.time-time) <= .025);
  for (let i = next; i < notes.length && notes[i].time <= time + travel; i++) {
    const note = notes[i];
    const until = note.time - time;
    const fraction = 1 - until / travel;
    // Dim overdue tiles as they cross the line. Fade the moving layers
    // individually to avoid applying a full-board mask every frame.
    const opacity = until < 0 ? Math.max(0, 1 + until / game.limit) : Math.min(1, fraction / .12);
    drawNote(note, fraction, boardHeight, opacity);
  }
}
function measureBoard() {
  boardHeight = floor.getBoundingClientRect().height;
}
function demo() {
  measureBoard();
  clearBoard();
  lines(.17);
  const height = boardHeight;
  const shown = new Set();
  const count = Math.min(7, pads.filter(p => !p.disabled).length);
  for (const note of notes) {
    if (!shown.has(note.lane)) {
      drawNote(note, 1 - shown.size * (height < 200 ? .67 : .77) / Math.max(1,count-1), height);
      shown.add(note.lane);
      if (shown.size === count) break;
    }
  }
  highlight(notes[0]);
  ui.target.classList.add('aligned');
}
new ResizeObserver(() => {
  if (mode === 'idle') demo();
  else measureBoard();
}).observe(floor);

function setTrack(song) {
  track = song;
  save('piano.track',track.id);
  level = $('input[name="level"]:checked').value;
  layout = $('input[name="layout"]:checked').value;
  timeline = Rhythm.timeline(track, level);
  delete ui.board.dataset.bpm;
  clearBoard();
  notes = Rhythm.chart(track,level,layout,custom);
  keyboard();
  notes.forEach((n,i) => n.index = i);
  $('.now use').setAttribute('href','#art-'+track.id);
  $('.now strong').textContent = track.title;
}

function switchTrack(step) {
  const song = PianoScores[(PianoScores.indexOf(track) + step + PianoScores.length) % PianoScores.length];
  const active = mode !== 'idle';
  const focusTrack = $('#songs').contains(document.activeElement);
  if (mode === 'results') panel.close();
  if (document.body.classList.contains('playing')) {
    setTrack(song);
    ui.count.hidden = true;
  } else {
    select(song);
    if (focusTrack) records.get(song).pick.focus({preventScroll:true});
  }
  if (active) begin();
}

$('#arrows button:first-child').onclick = () => switchTrack(-1);
$('#arrows button:last-child').onclick = () => switchTrack(1);

function select(song) {
  request++;
  cancelAnimationFrame(frame);
  audio.stop();
  mode = 'idle';
  setTrack(song);
  $('.track-heading').append($('#arrows'));
  document.body.classList.remove('playing');
  $('#live').hidden = true;
  ui.count.hidden = true;
  label(layout === 'custom' && custom.includes(' ') ? 'Bottom edge on the white line · ␣ means space.' :
    matchMedia('(pointer: coarse)').matches ? 'Tap the column as the bottom edge hits the line.' :
    'Press when the bottom edge meets the white line.');
  $('#record').textContent = notes.length + ' notes · ' + (best() ? 'Best ' + best().toLocaleString() : 'No score yet');
  updateButtons();
  demo();
}

function scores() {
  ui.score.textContent = game.score.toLocaleString();
  ui.combo.textContent = game.combo + '×';
  ui.accuracy.textContent = game.next || game.faults ? game.accuracy().toFixed(1) + '%' : '—';
}
function pulse({lane, row}, hit) {
  const cap = pads[lane].caps[row];
  if (cap && !cap.classList.contains('inactive')) {
    cap.classList.add('down');
    clearTimeout(cap.release);
    cap.release = setTimeout(() => cap.classList.remove('down'), 85);
  }
  if (reduced.matches) return;
  const light = lanes[lane].firstChild;
  light.dataset.row = row;
  light.animate([{opacity:hit ? .46 : .17},{opacity:0}], {duration:240,easing:'ease-out'});
  if (!hit) return;
  // Animate a single prepainted burst instead of allocating eight new
  // elements, shadows and animation callbacks for each successful strike.
  const burst = bursts[lane];
  burst.dataset.row = row;
  burst.animate([{opacity:1,transform:'scale(.1)'},{opacity:0,transform:'scale(1)'}],
    {duration:320,easing:'ease-out'});
}
function feedback(result) {
  if (!result || result.kind === 'extra') return;
  const {kind, delta, points} = result;
  ui.marker.hidden = delta == null;
  let timing = kind === 'missed' ? 'Miss' : 'Wrong key';
  if (delta != null) {
    const ms = Math.round(Math.abs(delta) * 1000);
    timing = ms ? ms + ' ms ' + (delta < 0 ? 'early' : 'late') : 'On beat';
    ui.marker.style.left = 50 + 50 * Math.max(-1, Math.min(1, delta / game.limit)) + '%';
  }
  statusLine.dataset.grade = kind;
  statusLine.textContent = '+' + points + ' · ' + timing;
  scores();
}
function timeAt(stamp = performance.now()) {
  return (stamp - playback.origin) / 1000;
}
function press(key, lane, stamp) {
  if (panel.open || mode === 'loading') return;
  if (mode === 'idle') {
    const note = notes.find(n => lane == null ? n.key === key : n.lane === lane);
    if (!note) return;
    pulse(note,true);
    const id = ++request;
    audio.load().then(() => {
      if (id === request && !panel.open && !library.open) {
        audio.mix();
        audio.strike(note);
      }
    }).catch(() => { if (id === request) label('Piano unavailable. Check your connection.'); });
    return;
  }
  if (mode !== 'playing') return;
  const time = timeAt(stamp);
  // During the count-in (including resume), play freely without changing
  // the score or consuming any notes until the scoring window opens.
  if (time < playback.position - game.limit) {
    const sound = game.soundAt(time,key,lane);
    if (sound) {
      audio.strike(sound);
      pulse(sound, false);
      if (sound === notes[game.next] && time < sound.time - game.limit) {
        feedback({kind:'early', delta:time - sound.time, points:0});
      }
    }
    return;
  }
  const result = game.press(time,key,lane);
  if (result.sound) {
    audio.strike(result.sound);
    pulse(result.sound, !!result.note);
  }
  feedback(result);
}

function tick() {
  const time = timeAt();
  if (time >= timeline.end) return finish();
  const remaining = Math.ceil((playback.position - time) / playback.beat);
  if (ui.count.hidden !== (remaining <= 0)) ui.count.hidden = remaining <= 0;
  if (remaining > 0 && ui.count.textContent !== String(remaining)) ui.count.textContent = remaining;
  feedback(game.advance(time));
  render(time,game.next);
  visualize(performance.now());
  ui.meter.style.transform = 'scaleX(' + Math.max(0,time/timeline.end) + ')';
  frame = requestAnimationFrame(tick);
}

async function begin() {
  const id = ++request;
  cancelAnimationFrame(frame);
  audio.stop();
  mode = 'loading';
  updateButtons();
  label('Loading piano…');
  try {
    await audio.load();
    if (id !== request) return;
    if (document.hidden) return select(track);
    play(0);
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
  $('#pause').before($('#arrows'));
  clearBoard();
  scores();
  label('Bottom edge on white line = 100');
  audio.mix();
  measureBoard();
  const beat = 60 / timeline.at(position).bpm;
  playback = { beat, position, origin: performance.now() + (4*beat - position)*1000 };
  tick();
}
function pause() {
  if (mode !== 'playing') return;
  pausedAt = Math.max(playback.position, timeAt());
  if (pausedAt >= timeline.end - .08) return finish();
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
  const near = Math.round(game.perfectWindow * 1000);
  const mid = Math.round(game.goodWindow * 1000);
  const limit = Math.round(game.limit * 1000);
  for (const [name,value] of Object.entries({
    'Accuracy':game.accuracy().toFixed(1)+'%', 'Top combo':game.best+'×',
    ['Within '+near+' ms']:game.perfect, [near+1+'–'+mid+' ms']:game.good,
    [mid+1+'–'+limit+' ms']:game.close,'Missed':game.missed,
    'Extra keys':game.faults,'Personal best':best().toLocaleString(),
  })) {
    make(rows,'span','',name);
    make(rows,'b','',value);
  }
  const hits = game.next-game.missed;
  const drift = hits && Math.round(1000*game.drift/hits);
  $('#timing').textContent = hits ? 'Mean error ' + Math.round(1000*game.error/hits) + ' ms' +
    (drift ? ' · ' + Math.abs(drift) + ' ms ' + (drift < 0 ? 'early' : 'late') + ' on average' : '') : '';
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
  openPanel('Piano sound');
};
function setSound(key,value) {
  const slider = $('#'+key);
  slider.value = value;
  audio.settings[key] = slider.valueAsNumber;
  $('output[for="'+key+'"]').textContent = slider.value + '%';
  audio.mix();
}
for (const [key,value] of Object.entries(audio.defaults)) {
  setSound(key, read(key) ?? value);
  $('#'+key).oninput = e => { setSound(key,e.target.value); save(key,e.target.value); };
}
$('#reset').onclick = () => {
  for (const [key,value] of Object.entries(audio.defaults)) { setSound(key,value); save(key,value); }
};
for (const input of document.querySelectorAll('#picker input')) {
  if (read(input.name) === input.value) input.checked = true;
  input.onchange = () => { save(input.name,input.value); select(track); };
}
start.onclick = begin;
document.addEventListener('keydown',e => {
  if (library.open) return;
  if (e.key === '/' && mode === 'idle' && !panel.open && !e.isComposing &&
      !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    $('#browse').click();
    return;
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (!panel.open || mode === 'results') &&
      !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.target.closest('input')) {
    e.preventDefault();
    if (!e.repeat) switchTrack(e.key === 'ArrowLeft' ? -1 : 1);
    return;
  }
  if (e.isComposing || e.repeat || panel.open || e.metaKey || ((e.ctrlKey || e.altKey) && !e.getModifierState('AltGraph'))) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (mode === 'playing') pause();
    else if (mode !== 'idle') select(track);
    else $('#sound').click();
  } else if (e.key === 'Enter' && mode !== 'playing' && !e.target.closest('#sound, #back, #browse, .play-song, #arrows, .pad')) {
    e.preventDefault();
    start.click();
  } else if (e.key.length === 1 && !(e.key === ' ' && e.target.closest('button,a,input'))) {
    e.preventDefault();
    press(layout === 'custom' ? e.key : e.key.toLowerCase(), null, e.timeStamp);
  }
});
function hide() {
  if (mode === 'playing') pause();
  else if (mode === 'loading') select(track);
  else if (mode === 'idle') {
    request++;
    audio.stop();
  }
}
window.addEventListener('blur',hide);
document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
select(track);
