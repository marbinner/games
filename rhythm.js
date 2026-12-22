// Musical positions are sixteenths measured from the first strike.
// Chart and scoring use seconds, independent of the animation frame rate.
const Rhythm = (() => {
  const pads = 'dfjk';
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  // US QWERTY compressed to the ten number-key columns. Shifted characters
  // share a key. Outer punctuation stays at its own row's nearest edge.
  const rows = [
    ['1!`~','2@','3#','4$','5%','6^','7&','8*','9(','0)-_=+'],
    ['q','w','e','r','t','y','u','i','o','p[{]}\\|'],
    ['a','s','d','f','g','h','j','k','l',";:'\""],
    ['z','x','c','v','b','n','m',',<','.>','/?'],
    ['','','','',' ','','','','',''],
  ];
  const positions = new Map();
  rows.forEach((keys, row) => keys.forEach((group, lane) => {
    for (const key of group) positions.set(key, {lane, row});
  }));
  const position = key => positions.get(key.toLowerCase());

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
    const lastInLane = [];
    const keys = layout === 'letters' ? letters : enabled;
    let bag = [];
    for (const [tick, pitch, bass, power] of track.melody) {
      const time = seconds(tick);
      const last = notes.at(-1);
      if (last) last.duration = time - last.time;
      const free = k => time - (lastInLane[position(k).lane]?.time ?? -Infinity) > .32;
      let key;
      if (layout === 'pads') {
        // Keep the original four-finger chart, then place it on the keyboard.
        const direction = Math.sign(pitch - (last?.pitch ?? pitch)) || (random() < .5 ? -1 : 1);
        const from = last ? pads.indexOf(last.key) : 0;
        const target = pads[from + direction * (random() < .6 ? 1 : 2)];
        const choices = [...pads].filter(k => k !== pads[from]);
        let available = choices.filter(free);
        if (!available.length) available = choices;
        key = available.includes(target) ? target : available[Math.floor(random() * available.length)];
      } else {
        if (!bag.length) bag = [...keys];
        // Avoid stacking two tiles in one lane on fast runs. Narrow custom
        // sets can legitimately need that same column on consecutive beats.
        const choices = bag.length > 1 ? bag.filter(k => k !== last?.key) : bag;
        let available = choices.filter(free);
        if (!available.length) available = choices.filter(k => position(k).lane !== last?.lane);
        if (!available.length) available = choices;
        key = available[Math.floor(random() * available.length)];
        bag.splice(bag.indexOf(key), 1);
      }
      const {lane,row} = position(key);
      const previous = lastInLane[lane];
      if (previous) previous.spacing = (time - previous.time) / travel[level];
      const note = { time, lane, row, key, pitch, tick, bass, power, duration: 2.25 };
      lastInLane[lane] = note;
      notes.push(note);
    }
    return notes;
  }

  function round(notes, level) {
    const [perfect, good, limit] = windows[level];
    const game = { notes, next: 0, score: 0, combo: 0, best: 0,
      perfect: 0, good: 0, close: 0, missed: 0, faults: 0, drift: 0, error: 0 };
    const missed = new Set();

    function miss() {
      const note = notes[game.next++];
      missed.add(note);
      game.missed++;
      game.combo = 0;
      return { note, kind: 'missed', points: 0 };
    }
    function advance(now) {
      let result;
      while (game.next < notes.length && now > notes[game.next].time + limit) result = miss();
      return result;
    }

    // Playback is independent of judgement. Look on both sides of the hit
    // line, including notes that have already disappeared or been played.
    function soundAt(now, key, lane) {
      let nearest;
      for (const note of notes) {
        if (lane == null ? note.key !== key : note.lane !== lane) continue;
        if (!nearest || Math.abs(note.time-now) < Math.abs(nearest.time-now)) nearest = note;
        if (note.time >= now) break;
      }
      return nearest;
    }

    function press(now, key, lane) {
      const expired = advance(now);
      const matches = note => lane == null ? note.key === key : note.lane === lane;
      // In a fast run several notes can share a scoring window. Prefer the
      // closest matching strike without skipping an upcoming note.
      let target = -1;
      for (let i = game.next; i < notes.length; i++) {
        const delta = now - notes[i].time;
        if (now < notes[i].time - limit) break;
        if (matches(notes[i]) && (target < 0 || Math.abs(delta) < Math.abs(now - notes[target].time))) target = i;
        if (delta <= 0) break;
      }
      if (target < 0) {
        const sound = soundAt(now, key, lane);
        const delta = sound && now - sound.time;
        // A press just after expiry is already worth zero. Do not count
        // that same missed note a second time as an extra attempt.
        if (sound && delta > limit && delta <= .4 && missed.delete(sound)) {
          return { sound, kind: 'late', points: 0, delta };
        }
        if (game.next === notes.length) return { sound, kind: expired ? 'missed' : 'extra', points: 0 };
        game.combo = 0;
        game.faults++;
        if (sound === notes[game.next] && delta < -limit) return { sound, kind: 'early', points: 0, delta };
        return { sound, kind: 'wrong', points: 0 };
      }
      while (game.next < target) miss();
      const note = notes[game.next++];
      const delta = now - note.time;
      // Use the same millisecond precision as the feedback and summary.
      // Every accepted hit earns at least one point.
      const gap = Math.round(Math.abs(delta) * 1000) / 1000;
      const points = Math.max(1, Math.round(100 * (1 - gap / limit)));
      const kind = gap <= perfect ? 'perfect' : gap <= good ? 'good' : 'close';
      game[kind]++;
      game.best = Math.max(game.best, ++game.combo);
      game.score += points;
      game.drift += delta;
      game.error += Math.abs(delta);
      return { note, sound: note, kind, delta, points };
    }
    function accuracy() {
      const attempts = game.next + game.faults;
      return attempts ? game.score / attempts : 0;
    }
    return Object.assign(game, { advance, press, accuracy, soundAt, perfectWindow: perfect, goodWindow: good, limit });
  }

  return { timeline, chart, round, pads, travel, rows, position };
})();
if (typeof module !== 'undefined') module.exports = Rhythm;
