// Typing progress is bounded by the printable ASCII set, regardless of session length.
const KeyFluency = (() => {
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const symbols = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33))
    .filter(char => !/[a-z0-9]/i.test(char)).join('');
  const groups = { Lowercase: lowercase, Uppercase: lowercase.toUpperCase(), Numbers: numbers, Symbols: symbols, Space: ' ' };
  const defaults = lowercase + numbers + symbols;
  const day = 86400000;
  const intervals = [10, 30, 90, day, 3 * day, 7 * day];
  const goalMs = state => 12000 / state.goalWpm;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const printable = s => typeof s === 'string' && /^[ -~]+$/.test(s) && new Set(s).size === s.length;

  function record(attempts = 0, misses = 0) {
    return {
      attempts, misses, accuracy: attempts ? 1 - misses / attempts : 1,
      timed: 0, ms: 0, stage: -1, due: 0, hold: false,
    };
  }

  function initial(characters, adaptive, stats) {
    const state = {
      version: 1, enabled: printable(characters) ? characters : defaults,
      adaptive: adaptive !== 'false', goalWpm: 40,
      turns: 0, lastReview: -4, pace: 0, stats: {}, checks: [],
    };
    // Old saves contain lifetime counts only. Seed accuracy without inventing times.
    for (const [char, r] of Object.entries(stats ?? {})) {
      if (char.length === 1 && printable(char) && count(r?.attempts) && r.attempts &&
          count(r.misses) && r.misses <= r.attempts) {
        state.stats[char] = record(r.attempts, r.misses);
        state.turns += r.attempts;
      }
    }
    return state;
  }

  function valid(s) {
    const time = ms => Number.isFinite(ms) && ms >= 0 && ms <= 5000;
    if (s?.version !== 1 || !printable(s.enabled) || typeof s.adaptive !== 'boolean' ||
        !count(s.goalWpm) || s.goalWpm < 5 || s.goalWpm > 300 ||
        !count(s.turns) || !time(s.pace) || !Number.isInteger(s.lastReview) ||
        s.lastReview < -4 || s.lastReview > s.turns ||
        !Array.isArray(s.checks) || s.checks.length > Math.min(100, s.turns) ||
        !s.checks.every(n => n === -1 || time(n)) ||
        !s.stats || typeof s.stats !== 'object' || Array.isArray(s.stats)) return false;
    let total = 0;
    for (const [char, r] of Object.entries(s.stats)) {
      if (char.length !== 1 || !printable(char) || !count(r?.attempts) || !r.attempts ||
          !count(r.misses) || r.misses > r.attempts || !count(r.timed) || r.timed > r.attempts - r.misses ||
          !time(r.ms) || !!r.timed !== !!r.ms || !Number.isFinite(r.accuracy) || r.accuracy < 0 || r.accuracy > 1 ||
          !Number.isInteger(r.stage) || r.stage < -1 || r.stage >= intervals.length ||
          !count(r.due) || typeof r.hold !== 'boolean') return false;
      total += r.attempts;
    }
    return total === s.turns;
  }

  function dueIn(r, turns, now) {
    if (!r || r.stage < 0) return Infinity;
    return r.due - (r.stage < 3 ? turns : now);
  }

  // Called exactly once per prompt, including when the first key was wrong.
  // The first keystroke after a pause provides accuracy but no timing evidence.
  function observe(state, prompt, correct, gap, now = Date.now()) {
    const { char, selection } = prompt;
    const r = state.stats[char] ??= record();
    const ms = correct && gap >= 30 && gap <= 5000 ? Math.round(gap) : 0;
    const due = dueIn(r, state.turns, now) <= 0;
    state.turns++;
    if (selection === 'review') state.lastReview = state.turns;
    if (selection === 'assessment') {
      state.checks.push(correct ? ms : -1);
      if (state.checks.length > 100) state.checks.shift();
    }
    if (!correct) r.misses++;
    r.accuracy += (Number(correct) - r.accuracy) / Math.min(8, ++r.attempts);
    if (ms) {
      // Recent keys count most. Limit the influence of a single hesitation.
      const sample = Math.min(ms, 2 * (r.ms || state.pace || ms));
      r.ms += (sample - r.ms) / Math.min(8, ++r.timed);
      state.pace = state.pace ? state.pace + (sample - state.pace) / 40 : sample;
    }
    if (!state.adaptive) return;
    if (!correct) {
      r.stage = 0;
      r.hold = false;
    } else if (r.stage < 0) {
      if (ms <= Math.max(goalMs(state), 1.5 * state.pace)) return;
      r.stage = 0;
    } else if (due && ms) {
      if (ms <= goalMs(state) || r.hold) {
        r.stage++;
        r.hold = false;
      } else r.hold = true;
    } else return;
    if (r.stage === intervals.length) {
      r.stage = -1;
      r.due = 0;
    } else {
      r.due = (r.stage < 3 ? state.turns : now) + intervals[r.stage];
    }
  }

  function sample(pool, weight, random) {
    let winner;
    let sum = 0;
    for (const char of pool) {
      const w = weight(char);
      if (w > 0 && random() * (sum += w) < w) winner = char;
    }
    return winner;
  }

  // Pending contains the already-visible prompts that precede the new one.
  // Plan reviews for the turn a key reaches the center, without moving the preview.
  function choose(state, pending = [], now = Date.now(), random = Math.random) {
    const { enabled, stats } = state;
    const uniform = selection => ({ char: enabled[Math.floor(random() * enabled.length)], selection });
    if (!state.adaptive) return uniform('random');
    const turns = state.turns + pending.length;
    const queued = pending.map(p => p.char);
    const pool = [...enabled];
    const due = pool.filter(c => !queued.includes(c) && dueIn(stats[c], turns, now) <= 0);
    if (due.length && turns - state.lastReview >= 3 && !pending.slice(-3).some(p => p.selection === 'review')) {
      const char = sample(due, c => {
        const r = stats[c];
        return 1 - dueIn(r, turns, now) / intervals[r.stage];
      }, random);
      return { char, selection: 'review' };
    }

    // Like math practice, reserve a portion for unbiased checks. Keep all
    // characters visible so the measured skill is normal continuous typing.
    const roll = random() * (due.length ? 75 : 100);
    if (roll < 10) return uniform('assessment');
    // With a small alphabet, excluding the entire queue would force a loop.
    const recent = queued.slice(Math.max(0, queued.length - Math.floor(pool.length / 3)));
    const fresh = pool.filter(c => !recent.includes(c) &&
      !(pool.length > 10 && stats[c]?.stage === 0 && stats[c].due > turns));
    const candidates = fresh.length ? fresh : pool;
    const goal = goalMs(state);
    const lag = r => Math.max(0, Math.min(2, r.ms / goal - 1)) * r.timed / (r.timed + 2);
    if (roll < 20) {
      const char = sample(candidates, c => {
        const r = stats[c];
        return r?.accuracy >= .8 && r.timed >= 2 ? lag(r) : 0;
      }, random);
      if (char) return { char, selection: 'speed' };
    }
    if (roll >= 20 && roll < 55) {
      const char = sample(candidates, c => {
        const r = stats[c];
        if (!r) return .01;
        // Shrink sparse estimates so one early error cannot dominate practice.
        const error = (1 - r.accuracy) * r.attempts / (r.attempts + 3);
        const difficulty = error + .3 * lag(r);
        return .01 + difficulty * (.1 + difficulty);
      }, random);
      if (char) return { char, selection: 'weakness' };
    }
    const char = sample(candidates, c => 1 / (1 + (stats[c]?.attempts || 0)) ** 1.5, random);
    return { char, selection: 'explore' };
  }

  function status(r, goal) {
    if (!r) return 'unseen';
    if (r.accuracy < .8) return 'difficult';
    if (r.timed < 2) return 'unseen';
    return r.ms > goal ? 'slow' : 'fluent';
  }

  return { groups, defaults, initial, valid, goalMs, dueIn, observe, choose, status };
})();

if (typeof module !== 'undefined') module.exports = KeyFluency;
