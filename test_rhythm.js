const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const Rhythm = require('./rhythm');
const tracks = require('./piano-scores');

test('every piano chart plays the complete melody with its own tempo and playable fingering', () => {
  assert.equal(new Set(tracks.map(t => t.id)).size, 6);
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
        assert.equal(note.key,Rhythm.pads[note.lane]);
        assert.ok(note.key);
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

const fixtures = [...Rhythm.pads].map((key,lane)=>({ time:lane*.5, lane, key }));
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
  assert.equal(game.press(.1,null,1).kind,'perfect');
  assert.equal(game.missed,1);
  assert.equal(game.next,2);
  assert.equal(game.press(.2,'j').kind,'perfect');
  game.advance(1);
  assert.equal(game.missed,2);
  assert.equal(game.best,2);
  assert.equal(game.combo,0);
  assert.equal(game.accuracy(),50);
});
