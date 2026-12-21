const test = require('node:test');
const assert = require('node:assert/strict');
const keys = require('./key-fluency');

function seeded() {
  let seed = 42;
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test('defaults and earlier saves keep their exact key choices and first attempts', () => {
  const fresh = keys.initial();
  assert.equal(fresh.adaptive, true);
  assert.equal(fresh.enabled.length, 68);
  assert.doesNotMatch(fresh.enabled, /[A-Z ]/);
  assert.equal(keys.goalMs(fresh), 300);
  const legacy = keys.initial(' A<', 'false', {
    ' ': { attempts: 10, misses: 3 }, A: { attempts: 20, misses: 4 }, bad: {}, a: { attempts: 0 },
  });
  assert.equal(legacy.turns, 30);
  assert.equal(legacy.stats.A.accuracy, .8);
  assert.equal(legacy.stats.A.timed, 0);
  assert.equal(legacy.enabled, ' A<');
  assert.equal(legacy.adaptive, false);
  assert(keys.valid(legacy));
});

test('missed and slow keys get extra practice, with unbiased checks and full coverage', () => {
  const state = keys.initial('abcdefghij', 'false');
  const random = seeded();
  for (const char of state.enabled) {
    for (let i = 0; i < 24; i++) keys.observe(state, { char }, char !== 'a' || i % 2 === 1, char === 'b' ? 550 : 200);
  }
  state.adaptive = true; // Isolate key weights from the separate review schedule.
  const counts = {}, checks = {};
  for (let i = 0; i < 30000; i++) {
    const { char, selection } = keys.choose(state, [], 0, random);
    counts[char] = (counts[char] || 0) + 1;
    if (selection === 'assessment') checks[char] = (checks[char] || 0) + 1;
  }
  for (const char of state.enabled) {
    assert(checks[char] > 225 && checks[char] < 375);
    if (char !== 'a' && char !== 'b') {
      assert(counts.a > 2 * counts[char]);
      assert(counts.b > 2 * counts[char]);
    }
  }
  assert.equal(keys.status(state.stats.a, 300), 'difficult');
  assert.equal(keys.status(state.stats.b, 300), 'slow');
  assert.equal(keys.status(state.stats.b, 600), 'fluent');
  for (let i = 0; i < 30; i++) keys.observe(state, { char: 'a' }, true, 180);
  assert.equal(keys.status(state.stats.a, 300), 'fluent');
});

test('queue schedules the first review after ten intervening keys and avoids double booking', () => {
  const state = keys.initial();
  const pending = [...'12345678'].map(char => ({ char }));
  const pick = () => keys.choose(state, pending, 0, () => .8);
  keys.observe(state, { char: 'a' }, false, 300, 0);
  for (let i = 0; i < 2; i++) {
    assert.notEqual(pick().char, 'a');
    keys.observe(state, pending.shift(), true, 200, 0);
    pending.push({ char: 'c' });
  }
  assert.deepEqual(pick(), { char: 'a', selection: 'review' });
  pending.push(pick());
  assert.notEqual(pick().selection, 'review');
  for (let i = 0; i < 8; i++) keys.observe(state, pending.shift(), true, 200, 0);
  keys.observe(state, pending.shift(), true, 200, 0);
  assert.equal(state.stats.a.stage, 1);
  assert.equal(state.stats.a.due, state.turns + 30);
});

test('reviews space out across days, respect pauses and restart after a miss', () => {
  const state = keys.initial();
  const day = 86400000;
  let now = 1234567890000;
  const respond = (correct, gap) => keys.observe(state, { char: 'x' }, correct, gap, now);
  respond(false, 200);
  const x = state.stats.x;
  for (const n of [10, 30, 90]) {
    assert.equal(keys.dueIn(x, state.turns, now), n);
    for (let i = 0; i < n; i++) keys.observe(state, { char: 'y' }, true, 200, now);
    respond(true, undefined);
    assert.equal(x.timed, (n === 10 ? 0 : n === 30 ? 1 : 2));
    respond(true, 200);
  }
  assert.equal(x.due, now + day);
  now += day;
  respond(true, 400); // A slow review needs two successful passes.
  assert.equal(x.stage, 3);
  for (const days of [1, 3, 7]) {
    assert.equal(x.due, now + day * days);
    now = x.due;
    respond(true, 200);
  }
  assert.equal(x.stage, -1);
  respond(true, 800);
  assert.equal(x.stage, 0);
  respond(false, 200);
  assert.equal(x.due, state.turns + 10);
  assert(keys.valid(state));
});

test('tiny alphabets, disabled practice, pauses and bounded random check history', () => {
  const state = keys.initial(' ');
  for (let i = 0; i < 130; i++) {
    assert.equal(keys.choose(state).char, ' ');
    keys.observe(state, { char: ' ', selection: 'assessment' }, true, i % 2 ? 5 : 5001);
  }
  assert.equal(state.stats[' '].timed, 0);
  assert.equal(state.checks.length, 100);
  state.enabled = 'xZ';
  state.adaptive = false;
  const random = seeded();
  let xs = 0;
  for (let i = 0; i < 5000; i++) {
    const p = keys.choose(state, [], 0, random);
    assert.equal(p.selection, 'random');
    assert(state.enabled.includes(p.char));
    xs += Number(p.char === 'x');
    keys.observe(state, p, p.char !== 'x', 200);
  }
  assert(Math.abs(xs - 2500) < 100);
  assert.equal(state.stats.x.stage, -1);
  assert(keys.valid(state));
});

test('long sessions stay bounded, keep review spacing, and round-trip with valid data', () => {
  const state = keys.initial(Object.values(keys.groups).join(''));
  const random = seeded();
  const queue = [];
  let lastReview = -4;
  const seen = new Set();
  for (let i = 0; i < 12000; i++) {
    const now = 1700000000000 + i * 100000;
    while (queue.length < 9) queue.push(keys.choose(state, queue, now, random));
    const prompt = queue.shift();
    if (prompt.selection === 'review') {
      assert(i - lastReview >= 4);
      lastReview = i;
    }
    seen.add(prompt.selection);
    keys.observe(state, prompt, random() > .13, 140 + 500 * random(), now);
  }
  assert.equal(seen.size, 5);
  assert.equal(Object.keys(state.stats).length, 95);
  const json = JSON.stringify(state);
  assert(json.length < 30000);
  assert(keys.valid(JSON.parse(json)));
  for (const invalid of [null, [], {}, { ...state, turns: -1 }, { ...state, enabled: 'aa' },
    { ...state, goalWpm: 0 }, { ...state, checks: [-5] }, { ...state, stats: { a: null } }]) {
    assert(!keys.valid(invalid));
  }
  state.stats.a.due = 'bad';
  assert(!keys.valid(state));
});
