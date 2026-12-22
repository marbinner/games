const assert = require('node:assert/strict');
const test = require('node:test');
const Falling = require('./falling');

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function clear(round, tile) {
  let result;
  for (const char of tile.answer) result = round.type(char);
  assert.equal(result.hit, tile);
  assert.ok(!round.tiles.includes(tile));
}

test('keys use the selected set, shuffle before repeating and allow any visible tile', () => {
  const keys = 'aBc# =9?';
  const game = Falling.create({ keys, random: random(3) });
  const seen = new Set(game.tiles.map(t => t.answer));
  clear(game, game.tiles.at(-1));
  while (game.score < keys.length) {
    const tile = game.tiles[0];
    seen.add(tile.answer);
    assert.equal(tile.label, tile.answer === ' ' ? '␣' : tile.answer);
    clear(game, tile);
    assert.ok(game.tiles.length >= 2);
  }
  assert.equal(seen.size, keys.length);
  assert.ok([...seen].every(c => keys.includes(c)));
});

test('with one selected character the lowest matching tile clears first', () => {
  const game = Falling.create({ keys: ' ' });
  for (let i = 0; i < 30; i++) {
    assert.equal(game.tiles[0].label, '␣');
    clear(game, game.tiles[0]);
    game.advance(250);
  }
  assert.equal(game.score, 30);
  assert.equal(game.streak, 30);
  assert.equal(game.type('!').wrong, '!');
  assert.equal(game.longest, 30);
  assert.equal(game.streak, 0);
  assert.equal(game.misses.length, 0);
});

test('products are unambiguous, exclude 1 and can be cleared in any order', () => {
  for (const drill of ['single', 'double', 'mixed']) {
    const game = Falling.create({ drill, random: random(47) });
    const widths = new Set();
    for (let i = 0; i < 1500; i++) {
      // Keep the simulated player in step with the increasing speed.
      if (game.tiles.length < 3) game.advance((drill === 'single' ? 700 : 1400) / (1 + i / 30));
      const tile = game.tiles[i % game.tiles.length];
      const [a, b] = tile.label.split(' × ').map(Number);
      widths.add(String(b).length);
      assert.ok(a >= 2 && a <= 9 && b >= 2 && b <= 99);
      assert.equal(tile.answer, String(a * b));
      for (const other of game.tiles) {
        if (other === tile) continue;
        assert.ok(!tile.answer.startsWith(other.answer));
        assert.ok(!other.answer.startsWith(tile.answer));
        assert.notEqual(tile.lane, other.lane);
      }
      clear(game, tile);
      assert.equal(game.input, '');
    }
    assert.deepEqual([...widths].sort(), drill === 'mixed' ? [1, 2] : [drill === 'single' ? 1 : 2]);
    assert.equal(game.score, 1500);
  }
});

test('math mixes all chosen sizes evenly with correct, unambiguous answers', () => {
  for (const ids of [Falling.exercises, ['mul12', 'sub21', 'add11'], ['add22'], ['sub11']]) {
    const game = Falling.create({ drill: ids.join(','), random: random(9) });
    let zero = false;
    for (let pass = 0; pass < 150; pass++) {
      const seen = [];
      for (let i = 0; i < ids.length; i++) {
        const [tile, other] = game.tiles;
        const [a, op, b] = tile.label.split(' ');
        seen.push({ '×': 'mul', '+': 'add', '−': 'sub' }[op] + a.length + b.length);
        const expected = op === '+' ? Number(a) + Number(b) : op === '−' ? a - b : a * b;
        assert.equal(String(expected), tile.answer);
        assert.ok(expected >= 0);
        if (expected === 0) zero = true;
        assert.ok(!tile.answer.startsWith(other.answer) && !other.answer.startsWith(tile.answer));
        clear(game, tile);
      }
      assert.deepEqual(seen.sort(), [...ids].sort());
    }
    if (ids.length === 1 && ids[0] === 'sub11') assert.ok(zero);
  }
});

test('saved multiplication presets keep their score keys and custom mixes round-trip', () => {
  for (const name of ['single', 'double', 'mixed', 'mul22,add11,sub21']) {
    assert.equal(Falling.drillName(Falling.selected(name)), name);
  }
  assert.deepEqual(Falling.selected('mixed'), ['mul11', 'mul12']);
  assert.deepEqual(Falling.selected('sub11,invalid,add22,sub11'), ['add22', 'sub11']);
  assert.throws(() => Falling.create({ drill: '' }), /at least one/);
});

test('math keeps accelerating past 24 points across all paces', () => {
  for (const pace of Object.keys(Falling.paces)) {
    const game = Falling.create({ pace, random: random(92) });
    for (const score of [0, 24, 30, 60, 120]) {
      while (game.score < score) clear(game, game.tiles[0]);
      const y = game.tiles[0].y;
      game.advance(100);
      const expected = 100 / 3600 * .32 * Falling.paces[pace] * (1 + score / 30);
      assert.ok(Math.abs(game.tiles[0].y - y - expected) < 1e-10);
    }
  }
});

test('math accepts partial digits and recovers after an impossible answer', () => {
  const game = Falling.create({ random: random(4) });
  const target = game.tiles[1];
  game.type(target.answer[0]);
  assert.equal(game.input, target.answer[0]);
  game.type('x');
  assert.equal(game.input, target.answer[0]);
  const bad = [...'1234567890'].find(d => !game.tiles.some(t => t.answer.startsWith(game.input + d)));
  assert.ok(game.type(bad).wrong);
  assert.equal(game.input, '');
  clear(game, target);
  assert.equal(game.score, 1);
});

test('landings expire targets and three lost lives end a round', () => {
  const game = Falling.create({ random: random(12) });
  const first = game.tiles[0];
  game.type(first.answer[0]);
  assert.equal(game.advance(3500).length, 0);
  assert.deepEqual(game.advance(50), [first]);
  assert.ok(!game.tiles.includes(first));
  assert.ok(!game.input || game.tiles.some(t => t.answer.startsWith(game.input)));
  assert.equal(game.over, false);
  game.advance(7200);
  assert.equal(game.over, true);
  assert.equal(game.misses.length, 3);
  assert.deepEqual(game.advance(1000), []);
  game.type('5');
  assert.equal(game.score, 0);
});

test('pace controls the deadline and successful clears gradually speed up play', () => {
  const distance = (pace, clears = 0) => {
    const game = Falling.create({ keys: 'abcde', pace, random: random(8) });
    for (let i = 0; i < clears; i++) clear(game, game.tiles[0]);
    const y = game.tiles[0].y;
    game.advance(80);
    return game.tiles[0].y - y;
  };
  assert.ok(distance('fast') > distance('normal'));
  assert.ok(distance('normal') > distance('relaxed'));
  assert.ok(distance('normal', 40) > distance('normal'));
});
