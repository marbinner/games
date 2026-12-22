// A round uses its own shuffled decks and clock. Falling prompts are never
// observations for the practice models.
const Falling = (() => {
  const paces = { relaxed: .65, normal: 1, fast: 1.45 };

  const exercises = ['mul11', 'mul12', 'mul22', 'add11', 'add12', 'add22', 'sub11', 'sub21', 'sub22'];
  // Preserve the original multiplication settings and best-score keys.
  const presets = { single: 'mul11', double: 'mul12', mixed: 'mul11,mul12' };

  function selected(drill) {
    const ids = (Object.hasOwn(presets, drill) ? presets[drill] : drill).split(',');
    return exercises.filter(id => ids.includes(id));
  }

  function drillName(ids) {
    const value = ids.join(',');
    return Object.keys(presets).find(key => presets[key] === value) || value;
  }

  function problems(id) {
    const op = id.slice(0, 3);
    const sign = { mul: '×', add: '+', sub: '−' }[op];
    const min = digits => digits === '2' ? 10 : op === 'mul' ? 2 : 1;
    const items = [];
    for (let a = min(id[3]); a < 10 ** id[3]; a++) {
      for (let b = min(id[4]); b < 10 ** id[4]; b++) {
        if (op === 'sub' && b > a) break;
        const answer = op === 'mul' ? a * b : op === 'add' ? a + b : a - b;
        items.push({ label: `${a} ${sign} ${b}`, answer: String(answer) });
      }
    }
    return items;
  }

  function shuffle(items, random) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  function deck(items, random) {
    let remaining = [];
    return matches => {
      if (!remaining.length) remaining = shuffle([...items], random);
      const i = remaining.findIndex(matches);
      // If all remaining cards conflict with visible ones, keep them for later.
      if (i === -1) return shuffle([...items], random).find(matches);
      return remaining.splice(i, 1)[0];
    };
  }

  function create({ keys, drill = 'double', pace = 'normal', random = Math.random }) {
    const math = !keys;
    const lanes = math ? 3 : 5;
    const round = { tiles: [], misses: [], score: 0, streak: 0, longest: 0, input: '', over: false };
    const ids = math ? selected(drill) : [];
    if (math && !ids.length) throw new Error('Choose at least one math exercise.');
    const decks = ids.map(id => deck(problems(id), random));
    const order = [];
    const chars = !math && deck([...keys].map(char => ({
      label: char === ' ' ? '␣' : char, answer: char,
    })), random);
    const mathInterval = ids.includes('mul22') ? 6000 : ids.every(id => id.endsWith('11')) ? 2000 : 3600;
    const interval = (math ? mathInterval : 820) / paces[pace];
    const spacing = math ? .32 : .235;
    let untilNext = 0;

    function nextPrompt() {
      const visible = round.tiles.map(t => t.answer);
      if (!math) {
        const used = new Set(visible);
        return chars(c => used.size === keys.length || !used.has(c.answer));
      }
      // Give each selected exercise one turn per shuffle, regardless of deck size.
      if (!order.length) order.push(...shuffle([...decks], random));
      const draw = order.pop();
      // Automatic submission must never steal the first digit(s) of another answer.
      return draw(p => visible.every(a => !a.startsWith(p.answer) && !p.answer.startsWith(a)));
    }

    function spawn(y, lastLane) {
      const free = Array.from({ length: lanes }, (_, i) => i)
        .filter(lane => !round.tiles.some(t => t.lane === lane));
      const choices = free.length > 1 ? free.filter(lane => lane !== lastLane) : free;
      const lane = choices[Math.floor(random() * choices.length)];
      round.tiles.push({ ...nextPrompt(), lane, y });
      untilNext = spacing - y;
    }
    for (let n = math ? 2 : 3; n >= 0; n--) spawn(.045 + n * spacing);

    // y is a fraction of the playable height. Advance to the input timestamp
    // as well as on animation frames so late answers cannot beat the deadline.
    function advance(ms) {
      if (round.over) return [];
      const speed = 1 + (math ? round.score / 30 : Math.min(.8, round.score / 80));
      const distance = ms / interval * spacing * speed;
      untilNext -= distance;
      for (const tile of round.tiles) tile.y += distance;
      const landed = [];
      while (round.tiles[0]?.y >= 1) {
        const tile = round.tiles.shift();
        landed.push(tile);
        round.misses.push(tile);
        round.streak = 0;
        if (round.misses.length === 3) {
          round.over = true;
          break;
        }
      }
      if (round.input && !round.tiles.some(t => t.answer.startsWith(round.input))) round.input = '';
      if (!round.over && round.tiles.length < lanes && (untilNext <= 0 || round.tiles.length < 2)) spawn(0);
      return landed;
    }

    function type(char) {
      if (round.over || (math && !/^[0-9]$/.test(char))) return;
      const answer = round.input + char;
      const tile = round.tiles.find(t => t.answer === answer);
      if (!tile && math && round.tiles.some(t => t.answer.startsWith(answer))) {
        round.input = answer;
        return;
      }
      round.input = '';
      if (!tile) {
        round.streak = 0;
        return { wrong: answer };
      }
      round.score++;
      round.longest = Math.max(round.longest, ++round.streak);
      round.tiles.splice(round.tiles.indexOf(tile), 1);
      // Keep a choice of targets even when answers outpace the next drop.
      if (round.tiles.length < 2 || untilNext <= 0) spawn(0, tile.lane);
      return { hit: tile };
    }

    return Object.assign(round, { advance, type });
  }

  return { create, paces, exercises, selected, drillName };
})();

if (typeof module !== 'undefined') module.exports = Falling;
