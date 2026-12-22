const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('./fluency');

const now = Date.UTC(2026, 0, 1);
const fact = F.index(7, 48);

function generator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test('all 810 saved indices retain their tens, units and carry features', () => {
  assert.equal(F.problems.length, 810);
  for (const { a, b, i, features } of F.problems) {
    assert.equal(F.index(a, b), i);
    assert.ok(a >= 1 && a <= 9 && b >= 10 && b <= 99);
    const carry = Math.floor(a * b / 100) > Math.floor(a * (b - b % 10) / 100);
    assert.ok(features.includes('carry' + Number(carry)));
    assert.ok(features.includes('t' + a + Math.floor(b / 10)));
    assert.ok(features.includes('u' + a + b % 10));
  }
});

test('practice skips the ones table even when an old review is due', () => {
  const m = F.empty();
  F.observe(m, F.index(1, 37), -1, now, 0, true, 'random');
  assert.ok(F.valid(m));
  assert.equal(F.practiceProblems.length, 720);
  assert.ok(F.practiceProblems.every(p => p.a >= 2 && F.problems[p.i] === p));
  const next = F.choose(m, { solved: 4, now, random: () => 0 });
  assert.equal(next.selection, 'assessment');
  assert.deepEqual(next.left, [2]);
  assert.deepEqual(next.right, [10]);
});

test('unseen pairs borrow evidence from shared components, not the exact answer', () => {
  const m = F.empty();
  const related = F.problems[F.index(7, 38)];
  const other = F.problems[F.index(6, 38)];
  for (let i = 0; i < 8; i++) {
    F.observe(m, fact, i % 2 ? -1 : 9500, now, i, true, 'weakness');
  }
  const a = F.estimate(m, related, now);
  const b = F.estimate(m, other, now);
  const exact = F.estimate(m, F.problems[fact], now);
  assert.ok(a.accuracy < b.accuracy);
  assert.ok(a.ms > b.ms);
  assert.ok(exact.uncertainty < a.uncertainty);
  assert.ok(F.estimate(m, F.problems[fact], now + F.DAY).retention < exact.retention);
  assert.equal(F.status(m.facts[fact], 3000), 'difficult');
});

test('reviews become eligible after 3, 10, 30 problems and 1, 3, 7 days', () => {
  const m = F.empty();
  const random = generator(42);
  let solved = 0;
  let clock = now;
  F.observe(m, fact, -1, clock, solved++, true, 'weakness');
  const f = m.facts[fact];
  for (const space of [3, 10, 30, F.DAY, 3 * F.DAY, 7 * F.DAY]) {
    assert.equal(F.dueIn(f, solved, clock), space);
    if (space < F.DAY) {
      for (let j = 0; j < space; j++) F.observe(m, 0, 1000, clock, solved++, true, 'explore');
    } else {
      clock += space;
    }
    assert.equal(F.dueIn(f, solved, clock), 0);
    const task = F.choose(m, { solved, random, now: clock });
    assert.equal(task.selection, 'review');
    assert.equal(F.index(task.left[0], task.right[0]), fact);
    F.observe(m, fact, 1200, clock, solved++, true, 'review');
  }
  assert.equal(f.stage, -1);
  assert.equal(F.status(f, 3000), 'fluent');
  assert.equal(F.status(f, 1000), 'slow');
});

test('slow reviews need two passes and a miss resets the interval', () => {
  const m = F.empty();
  F.observe(m, fact, -1, now, 0, true, 'assessment');
  F.observe(m, fact, 6000, now, 4, true, 'review');
  assert.equal(m.facts[fact].stage, 0);
  F.observe(m, fact, 5000, now, 8, true, 'review');
  assert.equal(m.facts[fact].stage, 1);
  F.observe(m, fact, -1, now, 19, true, 'review');
  assert.equal(m.facts[fact].due, 23);
  assert.deepEqual(m.tests, [-1]);
});

test('strategy mix stays balanced in a long session with slow responses', () => {
  const m = F.empty();
  const random = generator(90);
  const counts = {};
  let current = F.choose(m, { solved: 0, now, random });
  for (let i = 0; i < 2000; i++) {
    const next = F.choose(m, { solved: i + 1, exclude: current, now, random });
    const id = F.index(current.left[0], current.right[0]);
    assert.ok(current.left[0] >= 2);
    assert.notEqual(F.index(next.left[0], next.right[0]), id);
    counts[current.selection] = (counts[current.selection] || 0) + 1;
    const ms = random() < .15 ? -1 : Math.round(4000 + 8000 * random());
    F.observe(m, id, ms, now, i, true, current.selection);
    current = next;
  }
  for (const [mode, share] of Object.entries({ weakness: .35, review: .25, explore: .2, speed: .1, assessment: .1 })) {
    assert.ok(Math.abs(counts[mode] / 2000 - share) < .04, JSON.stringify(counts));
  }
  assert.equal(m.tests.length, 100);
  assert.ok(F.valid(JSON.parse(JSON.stringify(m))));
});

test('full coverage fits the snapshot import budget and bad data is rejected', () => {
  const m = F.empty();
  for (let i = 0; i < 810; i++) F.observe(m, i, 7000, now, i, true, 'random');
  assert.equal(Object.keys(m.facts).length, 810);
  assert.ok(F.valid(m));
  assert.ok(JSON.stringify(m).length < 200000);
  m.facts[0].stage = 999;
  assert.ok(!F.valid(m));
});
