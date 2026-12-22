// Musical positions are sixteenths measured from the start of the recording.
// Chart and scoring use seconds, independent of the animation frame rate.
const Rhythm = (() => {
  const pads = 'dfjk';
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const travel = { easy: 2.05, normal: 1.72, expert: 1.45 };
  const windows = { easy: [.075, .135, .195], normal: [.055, .105, .155], expert: [.045, .085, .125] };

  function chart(track, level, layout, enabled) {
    const step = 15 / track.bpm;
    const pitches = new Map(track.melody);
    const end = track.bars * 16;
    const ticks = [];
    for (let tick = 0; tick <= end; tick++) {
      const beat = tick % 4 === 0;
      if (level === 'easy') {
        if (beat) ticks.push(tick);
      } else if (level === 'normal') {
        // Follow the hook, filling long rests with the underlying drum pulse.
        if (tick % 16 === 0 || (pitches.has(tick) && tick % 16 !== 15 && tick - ticks.at(-1) >= 2) ||
            (beat && tick - ticks.at(-1) >= 4 && !pitches.has(tick+1))) ticks.push(tick);
      } else if (pitches.has(tick) || (beat && !pitches.has(tick-1)) ||
                 (tick % 2 === 0 && !pitches.has(tick-1) && !pitches.has(tick+1))) {
        ticks.push(tick);
      }
    }
    // Replays keep the same fingering. The melody's contour guides lane changes.
    let seed = track.bpm;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const notes = [];
    const used = Array(4).fill(-Infinity);
    const keys = layout === 'letters' ? letters : enabled;
    let bag = [];
    let pitch = track.melody[0][1];
    for (const tick of ticks) {
      const time = tick * step;
      const last = notes.at(-1);
      const previous = pitch;
      pitch = pitches.get(tick) ?? pitch;
      const direction = Math.sign(pitch - previous) || (random() < .5 ? -1 : 1);
      const from = last?.lane ?? 0;
      const available = [0,1,2,3].filter(lane => lane !== from && time - used[lane] > .32);
      const target = from + direction * (random() < .6 ? 1 : 2);
      const lane = available.includes(target) ? target : available[Math.floor(random() * available.length)];
      used[lane] = time;
      let key = pads[lane];
      if (layout !== 'pads') {
        if (!bag.length) bag = [...keys];
        let i = Math.floor(random() * bag.length);
        if (bag.length > 1 && bag[i] === last?.key) i = (i+1) % bag.length;
        key = bag.splice(i, 1)[0];
      }
      notes.push({ time, lane, key, pitch, tick });
    }
    return notes;
  }

  function round(notes, level) {
    const [perfect, good, limit] = windows[level];
    const game = { notes, next: 0, score: 0, combo: 0, best: 0,
      perfect: 0, good: 0, close: 0, missed: 0, faults: 0, drift: 0 };
    function miss() {
      game.missed++;
      game.combo = 0;
      return { note: notes[game.next++], kind: 'missed' };
    }
    function advance(now) {
      let result;
      while (game.next < notes.length && now - notes[game.next].time > limit) result = miss();
      return result;
    }
    function press(now, key, lane) {
      advance(now);
      const first = notes[game.next];
      if (!first) return;
      const matches = note => lane == null ? note.key === key : note.lane === lane;
      // A late, skipped note cannot block a well-timed following note.
      while (now > notes[game.next].time && !matches(notes[game.next]) &&
             notes[game.next+1]?.time <= now + limit && matches(notes[game.next+1])) miss();
      const note = notes[game.next];
      const delta = now - note.time;
      if (delta < -limit || !matches(note)) {
        game.combo = 0;
        game.faults++;
        return { kind: delta < -limit ? 'early' : 'wrong' };
      }
      const gap = Math.abs(delta);
      const kind = gap <= perfect ? 'perfect' : gap <= good ? 'good' : 'close';
      game.next++;
      game[kind]++;
      game.best = Math.max(game.best, ++game.combo);
      game.score += { perfect: 100, good: 70, close: 40 }[kind];
      game.drift += delta;
      return { note, kind, delta };
    }
    function accuracy() {
      return game.next ? game.score / (game.next + game.faults) : 0;
    }
    return Object.assign(game, { advance, press, accuracy });
  }

  return { chart, round, pads, travel };
})();
if (typeof module !== 'undefined') module.exports = Rhythm;
