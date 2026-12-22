// Musical positions are sixteenths measured from the first strike.
// Chart and scoring use seconds, independent of the animation frame rate.
const Rhythm = (() => {
  const pads = 'dfjk';
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const travel = { easy: 2.05, normal: 1.72, expert: 1.45 };
  const windows = { easy: [.075, .135, .195], normal: [.055, .105, .155], expert: [.045, .085, .125] };

  // Change the tempo without dropping notes from the melody. Use the same
  // conversion for the chart, beat lines, count-in and song duration.
  function timeline(track, level) {
    const speed = { easy: .7, normal: 1, expert: 1.2 }[level];
    const sections = [];
    for (const [tick, base] of track.tempos || [[0,track.bpm]]) {
      const prev = sections.at(-1);
      const time = prev ? prev.time + (tick - prev.tick) * prev.step : 0;
      const bpm = Math.round(base * speed);
      sections.push({ tick, time, bpm, step: 15/bpm });
    }
    function seconds(tick) {
      const s = sections.findLast(s => s.tick <= tick) || sections[0];
      return s.time + (tick - s.tick) * s.step;
    }
    function at(time) {
      const s = sections.findLast(s => s.time <= time) || sections[0];
      return { tick: s.tick + (time - s.time) / s.step, bpm: s.bpm };
    }
    const end = seconds(track.melody.at(-1)[0]) + 2.8;
    return { seconds, at, end };
  }

  function chart(track, level, layout, enabled) {
    const {seconds} = timeline(track, level);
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
    for (const [tick, pitch, bass, power] of track.melody) {
      const time = seconds(tick);
      const last = notes.at(-1);
      if (last) last.duration = time - last.time;
      const direction = Math.sign(pitch - (last?.pitch ?? pitch)) || (random() < .5 ? -1 : 1);
      const from = last?.lane ?? 0;
      const available = [0,1,2,3].filter(lane => lane !== from && time - used[lane] > .32);
      if (!available.length) available.push(used.indexOf(Math.min(...used)));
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
      notes.push({ time, lane, key, pitch, tick, bass, power, duration: 2.25 });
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

  return { timeline, chart, round, pads, travel };
})();
if (typeof module !== 'undefined') module.exports = Rhythm;
