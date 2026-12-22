const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const Rhythm = require('./rhythm');
const tracks = require('./music/tracks');

test('recordings have reproducible charts aligned with their scores at every difficulty', () => {
  assert.equal(new Set(tracks.map(t => t.id)).size, 3);
  for (const track of tracks) {
    assert.ok(fs.statSync('music/' + track.id + '.mp3').size > 1000000);
    let count = 0;
    const melody = new Map(track.melody);
    for (const level of ['easy','normal','expert']) {
      const notes = Rhythm.chart(track,level,'pads');
      assert.deepEqual(notes, Rhythm.chart(track,level,'pads'));
      assert.equal(notes[0].time, 0);
      assert.ok(Math.abs(notes.at(-1).time - track.bars * 240 / track.bpm) < 1e-8);
      assert.ok(notes.length > count);
      count = notes.length;
      const last = {};
      const round = Rhythm.round(notes,level);
      for (const [i,note] of notes.entries()) {
        assert.ok(note.tick % 2 === 0 || melody.has(note.tick));
        if (level === 'easy') assert.equal(note.tick, i * 4);
        if (i > 0) assert.ok(notes[i-1].time < note.time);
        assert.equal(note.key,Rhythm.pads[note.lane]);
        assert.ok(note.key);
        assert.ok(note.time - (last[note.lane] ?? -1) > .32);
        last[note.lane] = note.time;
        if (melody.has(note.tick)) assert.equal(note.pitch,melody.get(note.tick));
        assert.equal(round.press(note.time,note.key).kind,'perfect');
      }
      assert.equal(round.accuracy(), 100);
      assert.equal(round.best,notes.length);
      assert.equal(round.score,100*notes.length);
    }
  }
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
