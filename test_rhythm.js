const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const Rhythm = require('./rhythm');
const tracks = require('./piano-scores');

test('every piano chart plays the complete melody with its own tempo and playable fingering', () => {
  assert.equal(new Set(tracks.map(t => t.id)).size, tracks.length);
  assert.ok(tracks.length >= 30);
  assert.ok(fs.statSync('music/piano.mp3').size > 3000000);
  for (const track of tracks) {
    let duration = Infinity;
    for (const level of ['easy','normal','expert']) {
      const notes = Rhythm.chart(track,level,'pads');
      const timing = Rhythm.timeline(track,level);
      assert.deepEqual(notes, Rhythm.chart(track,level,'pads'));
      assert.equal(notes[0].time, 0);
      assert.equal(notes.length, track.melody.length);
      assert.ok(timing.end < duration);
      duration = timing.end;
      assert.ok(notes.at(-1).time + notes.at(-1).duration < duration);
      const last = {};
      const round = Rhythm.round(notes,level);
      for (const [i,note] of notes.entries()) {
        const {tick,pitch,bass,power} = note;
        assert.deepEqual([tick,pitch,bass,power], track.melody[i]);
        assert.ok(pitch >= 24 && pitch <= 90);
        assert.ok(!bass || (bass >= 24 && bass+12 <= 90));
        assert.ok(power > 0 && power <= 1);
        assert.ok(Math.abs(timing.at(note.time).tick - tick) < 1e-8);
        assert.ok(note.duration > 0);
        if (i > 0) assert.equal(notes[i-1].duration,note.time-notes[i-1].time);
        assert.ok(Rhythm.pads.includes(note.key));
        assert.equal(note.lane, 'asdfghjkl;'.indexOf(note.key));
        assert.equal(note.row,2);
        assert.ok(note.time - (last[note.lane] ?? -1) > .32);
        last[note.lane] = note.time;
        assert.equal(round.press(note.time,note.key).kind,'perfect');
      }
      assert.equal(round.accuracy(), 100);
      assert.equal(round.best,notes.length);
      assert.equal(round.score,100*notes.length);
    }
  }
});

test('all songs have artwork, distinct charts and a playable time range', () => {
  const page = fs.readFileSync('rhythm.html','utf8');
  const credits = fs.readFileSync('music/CREDITS.txt','utf8');
  assert.equal(new Set(tracks.map(t => t.title)).size, tracks.length);
  assert.equal(new Set(tracks.map(t => JSON.stringify(t.melody))).size, tracks.length);
  for (const t of tracks) {
    assert.ok(page.includes('id="art-' + t.id + '"'), t.title);
    if (t.source) assert.ok(credits.includes('piece-info.cgi?id=' + t.source + '\n'), t.title);
    const timing = Rhythm.timeline(t,'normal');
    assert.ok(timing.end >= 30 && timing.end <= 100, t.title);
    assert.ok(t.melody.length >= 50 && t.melody.some(n => n[2]), t.title);
    const notes = Rhythm.chart(t,'normal','letters');
    assert.equal(new Set(notes.map(n => n.key)).size,26);
    assert.ok(notes.every(n => n.duration < 3), t.title);
    if (t.tempos) {
      assert.equal(t.tempos[0][1],t.bpm);
      for (const [tick,bpm] of t.tempos) {
        assert.ok(tick <= notes.at(-1).tick);
        assert.equal(timing.at(timing.seconds(tick)).bpm,bpm);
      }
    }
  }
});

test('Mountain King speeds up without jumping across tempo changes', () => {
  const track = tracks.find(t => t.id === 'king');
  const timing = Rhythm.timeline(track,'normal');
  let previous = 0;
  for (const [tick,bpm] of track.tempos) {
    const time = timing.seconds(tick);
    assert.ok(bpm > previous);
    assert.equal(timing.at(time).bpm,bpm);
    if (previous) assert.ok(Math.abs(time - timing.seconds(tick-4) - 60/previous) < 1e-8);
    previous = bpm;
  }
});

test('only correctly timed key presses return a strike to the piano', () => {
  const notes = Rhythm.chart(tracks[0], 'normal', 'pads');
  const round = Rhythm.round(notes, 'normal');
  assert.equal(round.press(-.4,notes[0].key).note, undefined);
  assert.equal(round.press(0,'x').note, undefined);
  assert.equal(round.advance(.18).kind, 'missed');
  assert.equal(round.press(notes[1].time,notes[1].key).note, notes[1]);
});

test('full keyboard charts use the requested characters, including spaces and case', () => {
  for (const keys of [' ','A','xy','pQ7* ', ' !"#$%&']) {
    const notes = Rhythm.chart(tracks[0],'normal','custom',keys);
    assert.deepEqual(new Set(notes.map(n=>n.key)),new Set(keys));
    if (keys.length > 1) assert.ok(notes.every((n,i) => n.key !== notes[i-1]?.key));
  }
  const letters = Rhythm.chart(tracks[2],'expert','letters');
  assert.equal(new Set(letters.map(n=>n.key)).size,26);
});

test('keyboard positions follow ten fixed QWERTY columns across all printable characters', () => {
  const keys = Array.from({length:95}, (_,i) => String.fromCharCode(32+i)).join('');
  for (const key of keys) {
    const {lane,row} = Rhythm.position(key);
    assert.ok(lane >= 0 && lane < 10);
    assert.ok(row >= 0 && row <= 4);
  }
  for (const [row,chars] of ['1234567890','qwertyuiop','asdfghjkl;','zxcvbnm,./'].entries()) {
    for (const [lane,key] of [...chars].entries()) {
      assert.deepEqual(Rhythm.position(key),{lane,row});
      assert.deepEqual(Rhythm.position(key.toUpperCase()),{lane,row});
    }
  }
  for (const [lane,key] of [...'!@#$%^&*()'].entries()) assert.deepEqual(Rhythm.position(key),{lane,row:0});
  assert.deepEqual(Rhythm.position('>'),Rhythm.position('.'));
  assert.deepEqual(Rhythm.position(':'),Rhythm.position(';'));
  assert.deepEqual(Rhythm.position('{'),{lane:9,row:1});
  assert.deepEqual(Rhythm.position('~'),{lane:0,row:0});
  assert.deepEqual(Rhythm.position(' '),{lane:4,row:4});
});

test('every song and speed keeps the keys in their physical columns, including single-column sets', () => {
  for (const track of tracks) for (const level of ['easy','normal','expert']) {
    for (const keys of [null, '1Qaz!', '7uJm&', ' ', 'abcXYZ123~<>;']) {
      const notes = Rhythm.chart(track,level,keys ? 'custom':'letters',keys);
      const game = Rhythm.round(notes,level);
      for (const {lane,row,key,time} of notes) {
        assert.deepEqual({lane,row}, Rhythm.position(key));
        assert.equal(game.press(time,null,lane).kind,'perfect');
      }
      assert.equal(new Set(notes.map(n=>n.lane)).size,keys ? new Set([...keys].map(k=>Rhythm.position(k).lane)).size : 10);
    }
  }
});

test('typing a different row of the correct column counts as a wrong key', () => {
  const notes = Rhythm.chart(tracks[0],'normal','custom','qaz');
  const game = Rhythm.round(notes,'normal');
  const wrong = notes[0].key === 'a' ? 'z' : 'a';
  assert.equal(game.press(0,wrong).kind,'wrong');
  assert.equal(game.press(0,notes[0].key).kind,'perfect');
});

const fixtures = [...Rhythm.pads].map((key,i)=>({ time:i*.5, ...Rhythm.position(key), key }));
test('judgement uses the hit timestamp, enforces windows and penalizes extra inputs', () => {
  const game = Rhythm.round(fixtures,'normal');
  assert.equal(game.press(-.2,'d').kind,'early');
  assert.equal(game.next,0);
  assert.equal(game.press(.01,'d').kind,'perfect');
  assert.equal(game.press(.48,'k').kind,'wrong');
  assert.equal(game.combo,0);
  assert.equal(game.press(.58,'f').kind,'good');
  assert.equal(game.press(.87,'j').kind,'close');
  assert.equal(game.advance(1.65),undefined);
  assert.equal(game.advance(1.66).kind,'missed');
  assert.equal(game.score,210);
  assert.equal(game.accuracy(),35);
  assert.equal(game.faults,2);
  assert.equal(game.next,4);
  assert.equal(game.press(1.8,'k'),undefined);
});

test('touch lanes are playable and missing a note never blocks the next hit', () => {
  const notes = fixtures.map(n => ({...n,time:n.time/5}));
  const game = Rhythm.round(notes,'expert');
  assert.equal(game.press(.1,null,notes[1].lane).kind,'perfect');
  assert.equal(game.missed,1);
  assert.equal(game.next,2);
  assert.equal(game.press(.2,'j').kind,'perfect');
  game.advance(1);
  assert.equal(game.missed,2);
  assert.equal(game.best,2);
  assert.equal(game.combo,0);
  assert.equal(game.accuracy(),50);
});
