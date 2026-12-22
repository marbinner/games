// One model for 1-digit by 2-digit multiplication, shared by the static and
// server-backed trainers. Only first responses are training observations.
const Fluency = (() => {
  const DAY = 86400000;
  const GOAL = 3000;
  const intervals = [3, 10, 30, DAY, 3 * DAY, 7 * DAY];
  const index = (a, b) => (a - 1) * 90 + b - 10;
  const problems = Array.from({ length: 810 }, (_, i) => {
    const a = 1 + Math.floor(i / 90);
    const b = 10 + i % 90;
    const tens = Math.floor(b / 10);
    const units = b % 10;
    const carry = (a * tens) % 10 + Math.floor(a * units / 10) >= 10;
    const features = ['base', 'x' + a, 't' + a + tens, 'u' + a + units,
      'carry' + Number(carry), 'distance' + Math.min(units, 10 - units),
      'digits' + String(a * b).length];
    return { i, a, b, features };
  });
  // Keep the original indices and features for saved progress and log replay.
  const practiceProblems = problems.filter(p => p.a > 1);
  const featureNames = new Set(problems.flatMap(p => p.features));
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));

  function empty() {
    return { version: 1, turns: 0, lastReview: -4, lastReviewAt: 0, weights: {}, facts: {}, tests: [] };
  }

  function valid(model) {
    const count = n => Number.isSafeInteger(n) && n >= 0;
    return model?.version === 1 && count(model.turns) && Number.isInteger(model.lastReview) && count(model.lastReviewAt) &&
      Array.isArray(model.tests) && model.tests.length <= 100 && model.tests.every(n => n === -1 || count(n)) &&
      model.weights && !Array.isArray(model.weights) && typeof model.weights === 'object' &&
      Object.entries(model.weights).every(([key, w]) => featureNames.has(key) &&
        Array.isArray(w) && w.length === 3 && w.every(Number.isFinite) && count(w[0])) &&
      model.facts && !Array.isArray(model.facts) && typeof model.facts === 'object' &&
      Object.entries(model.facts).every(([key, f]) => count(+key) && +key < 810 && count(f?.n) &&
        count(f.hits) && f.hits <= f.n && Number.isFinite(f.accuracy) && f.accuracy >= 0 &&
        f.accuracy <= 1 && Number.isFinite(f.ms) && f.ms >= 0 && count(f.last) &&
        count(f.due) && Number.isInteger(f.stage) && f.stage >= -1 && f.stage < intervals.length &&
        typeof f.hold === 'boolean');
  }

  // Shared logistic regression for correctness and linear regression on log
  // duration. Start with mild priors until observations distinguish the facts.
  function shared(model, p) {
    let logit = Math.log(4);
    let logTime = Math.log(5000);
    let uncertainty = 0;
    for (const key of p.features) {
      const w = model.weights[key];
      if (w) {
        logit += w[1];
        logTime += w[2];
      }
      uncertainty += 1 / Math.sqrt(1 + (w?.[0] || 0));
    }
    return {
      accuracy: 1 / (1 + Math.exp(-logit)),
      ms: Math.exp(clamp(logTime, Math.log(250), Math.log(60000))),
      uncertainty: uncertainty / p.features.length,
    };
  }

  function estimate(model, p, now) {
    const base = shared(model, p);
    const f = model.facts[p.i];
    if (!f?.n) return { ...base, retention: 1, uncertainty: .65 + .35 * base.uncertainty };
    const lifetime = Math.max(1, 2 ** Math.max(0, f.stage - 2), Math.min(30, f.hits / 2));
    const retention = 2 ** (-Math.max(0, now - f.last) / (DAY * lifetime));
    const personal = retention * f.n / (f.n + 3);
    const speed = retention * f.hits / (f.hits + 3);
    return {
      accuracy: base.accuracy * (1 - personal) + f.accuracy * personal,
      ms: base.ms * (1 - speed) + f.ms * speed,
      uncertainty: .35 * base.uncertainty + .65 / Math.sqrt(1 + f.n * retention),
      retention,
    };
  }

  function observe(model, i, ms, timestamp, solved, adaptive, selection, goal = GOAL) {
    const p = problems[i];
    const hit = ms >= 0;
    const prediction = shared(model, p);
    const duration = clamp(ms, 250, 60000);
    const error = Number(hit) - prediction.accuracy;
    const timeError = clamp(Math.log(duration / prediction.ms), -1.5, 1.5);
    for (const key of p.features) {
      const w = model.weights[key] ??= [0, 0, 0];
      const rate = 1 / Math.sqrt(1 + w[0]++ / 40);
      w[1] += .16 * rate * (error - .01 * w[1]);
      if (hit) w[2] += .065 * rate * (timeError - .01 * w[2]);
    }

    model.turns++;
    if (selection === 'review') {
      model.lastReview = model.turns;
      model.lastReviewAt = timestamp;
    }
    if (selection === 'assessment') {
      model.tests.push(ms);
      if (model.tests.length > 100) model.tests.shift();
    }
    const f = model.facts[i] ??= { n: 0, hits: 0, accuracy: 0, ms: 0, stage: -1, hold: false, due: 0 };
    f.last = timestamp;
    f.accuracy += (Number(hit) - f.accuracy) / Math.min(4, ++f.n);
    if (hit) f.ms += (duration - f.ms) / Math.min(4, ++f.hits);
    if (!adaptive) return;

    // Schedule from the first response, so a reveal followed by a correction
    // cannot advance a review. Any due fact can earn a longer interval.
    if (!hit) {
      f.stage = 0;
      f.hold = false;
    } else if (f.stage < 0) {
      // A challenging goal should not put every new fact into the queue.
      // Reserve short reviews for unusually slow answers and always for misses.
      if (ms <= Math.max(goal, 1.5 * prediction.ms)) return;
      f.stage = 0;
    } else if (selection === 'review' || dueIn(f, solved, timestamp) <= 0) {
      if (ms <= goal || f.hold) {
        f.stage++;
        f.hold = false;
      } else {
        f.hold = true;
      }
    } else {
      return;
    }
    if (f.stage === intervals.length) {
      f.stage = -1;
      f.due = 0;
    } else {
      const base = f.stage < 3 ? solved + 1 : timestamp;
      f.due = base + intervals[f.stage];
    }
  }

  function sample(items, weight, random) {
    let winner;
    let sum = 0;
    for (const p of items) {
      const w = weight(p);
      if (w > 0 && random() * (sum += w) < w) winner = p;
    }
    return winner;
  }

  function dueIn(f, solved, now) {
    if (!f || f.stage < 0) return Infinity;
    return f.due - (f.stage < 3 ? solved : now);
  }

  function choose(model, { exclude, solved, goal = GOAL, now = Date.now(), random = Math.random }) {
    const last = exclude?.id === 'mul12' ? index(exclude.left[0], exclude.right[0]) : -1;
    const pool = practiceProblems.filter(p => p.i !== last);
    const task = (p, selection) => ({ id: 'mul12', left: [p.a], right: [p.b], selection });
    const due = pool.filter(p => dueIn(model.facts[p.i], solved, now) <= 0);
    // Reserve at most one of every four turns for reviews. The preview is
    // chosen before the current response, so count its turn in the spacing.
    const turns = model.turns + Number(last !== -1);
    const ready = turns - model.lastReview >= 3 || now - model.lastReviewAt >= DAY;
    if (due.length && exclude?.selection !== 'review' && ready) {
      const picked = sample(due, p => {
        const f = model.facts[p.i];
        return 1 - dueIn(f, solved, now) / intervals[f.stage];
      }, random);
      return task(picked, 'review');
    }

    // Non-review shares are 35:20:10:10. Without due reviews, use their
    // unused share for exploration. Assessments ignore predicted difficulty.
    const roll = random() * (due.length ? 75 : 100);
    if (roll < 10) return task(pool[Math.floor(random() * pool.length)], 'assessment');
    const available = pool.filter(p => {
      const f = model.facts[p.i];
      return !f || f.stage < 0 || dueIn(f, solved, now) <= 0;
    });
    const candidates = available.length ? available : pool;
    if (roll < 20) {
      const speed = sample(candidates, p => {
        const f = model.facts[p.i];
        if (!f?.hits || f.accuracy < .75) return 0;
        return .1 + Math.min(3, f.ms / goal) ** 2;
      }, random);
      if (speed) return task(speed, 'speed');
    }
    if (roll >= 20 && roll < 55) {
      const weak = sample(candidates, p => {
        const pred = estimate(model, p, now);
        const difficulty = 1 - pred.accuracy + .5 * (1 - pred.retention) +
          .4 * clamp(Math.log(pred.ms / goal), 0, 2);
        // When many facts are due, weak ones can also earn a targeted slot.
        const f = model.facts[p.i];
        const priority = f?.stage >= 0 ? 1 + 12 * (1 - f.accuracy) : 1;
        return (.1 + difficulty) ** 2 * priority;
      }, random);
      return task(weak, 'weakness');
    }
    return task(sample(candidates, p => estimate(model, p, now).uncertainty ** 3, random), 'explore');
  }

  function status(f, goal) {
    if (!f?.n) return 'unseen';
    if (f.accuracy < .8) return 'difficult';
    if (f.ms > goal) return 'slow';
    return f.hits >= 2 ? 'fluent' : 'unseen';
  }

  return { GOAL, DAY, problems, practiceProblems, index, empty, valid, estimate, observe, dueIn, choose, status };
})();

if (typeof module !== 'undefined') module.exports = Fluency;
