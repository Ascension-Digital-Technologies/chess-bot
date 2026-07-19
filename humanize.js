(() => {
  'use strict';
  if (globalThis.VelocityHumanizer) return;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const randomBetween = (min, max, random = Math.random) => min + random() * Math.max(0, max - min);
  const smoothstep = (t) => t * t * (3 - 2 * t);

  function bellRandom(random = Math.random) {
    return (random() + random() + random() + random()) / 4;
  }

  function chooseDistinct(value, previous, min, max, random = Math.random, gap = 120) {
    if (!Number.isFinite(previous) || max - min <= gap * 1.5 || Math.abs(value - previous) >= gap) return value;
    const lowerRoom = previous - min;
    const upperRoom = max - previous;
    const direction = upperRoom >= lowerRoom ? 1 : -1;
    const shifted = previous + direction * randomBetween(gap, Math.max(gap, Math.min(max - min, gap * 2.8)), random);
    return clamp(shifted, min, max);
  }

  function estimateMovesRemaining(state = {}) {
    const pieceCount = Number(state.pieceCount) || 32;
    const fullmove = Number(state.fullmove) || 1;
    if (pieceCount <= 10) return Math.max(10, 30 - Math.floor(fullmove / 8));
    if (pieceCount <= 20) return Math.max(14, 36 - Math.floor(fullmove / 10));
    return Math.max(20, 42 - Math.floor(fullmove / 12));
  }

  function timingMultiplier(state = {}, result = {}, context = {}) {
    const legal = Number(result.legalMoves) || 0;
    const fullmove = Number(state.fullmove) || 1;
    const score = Math.abs(Number(result.score) || 0);
    const complexity = Number.isFinite(Number(context.complexity)) ? Number(context.complexity) : Math.min(1, legal / 35);
    let multiplier = 0.72 + complexity * 0.82;
    if (context.forcedMove || legal <= 1) multiplier *= 0.34;
    else if (legal <= 4) multiplier *= 0.68;
    if (context.inCheck) multiplier *= context.forcedMove ? 0.82 : 1.12;
    if (context.tacticalVolatility > 0.65) multiplier *= 1.18;
    if (context.candidateCloseness > 0.8) multiplier *= 1.12;
    if (fullmove <= 6 && context.gamePhase === 'opening') multiplier *= 0.62;
    else if (fullmove >= 28) multiplier *= 1.06;
    if (score > 700) multiplier *= 0.78;
    return multiplier;
  }

  function clockBudget(settings = {}, state = {}, context = {}) {
    const remaining = Number(state.remainingTimeMs ?? state.clockMs ?? settings.remainingTimeMs);
    const increment = Math.max(0, Number(state.incrementMs ?? settings.incrementMs) || 0);
    if (!(remaining > 0)) return null;
    const reserve = Math.max(1200, remaining * (remaining < 20000 ? 0.28 : 0.12));
    const usable = Math.max(100, remaining - reserve);
    const perMove = usable / estimateMovesRemaining(state) + increment * 0.72;
    const criticalBoost = 0.62 + (Number(context.complexity) || 0) * 1.15;
    const cap = Math.max(120, Math.min(remaining * 0.16, perMove * criticalBoost));
    return { remaining, reserve, perMove, cap };
  }

  function chooseMoveDelay(state, result, settings, memory = {}, random = Math.random, context = {}) {
    const min = clamp(Number(settings.minDelayMs) || 450, 100, 10000);
    const max = clamp(Number(settings.maxDelayMs) || 1800, min, 15000);
    const varied = settings.varyMoveTiming !== false;
    const midpoint = (min + max) / 2;
    let target;
    if (varied) {
      target = min + bellRandom(random) * (max - min);
      target *= timingMultiplier(state, result, context);
      const budget = clockBudget(settings, state, context);
      if (budget) target = Math.min(target, budget.cap);
      if (context.familiar) target *= 0.42;
      if (context.surprise > 0) target *= 1 + Math.min(0.5, context.surprise * 0.45);
      const timeDebt = Math.max(0, Number(memory.timeDebtMs) || 0);
      if (timeDebt > 0 && !context.forcedMove) {
        const repayment = Math.min(target * 0.34, timeDebt * (0.16 + (1 - (Number(context.complexity) || 0)) * 0.22));
        target -= repayment;
        memory.timeDebtMs = Math.max(0, timeDebt - repayment);
      }
      target = clamp(target, Math.min(min * 0.34, max), max * 1.55);
      target = chooseDistinct(target, memory.lastTargetDelayMs, Math.min(min * 0.34, max), max * 1.55, random, Math.min(240, Math.max(75, (max - min) * 0.14)));
    } else {
      target = midpoint;
    }
    const roundedTarget = Math.max(0, Math.round(target));
    const baseline = min + (max - min) * (0.34 + (Number(context.complexity) || 0) * 0.34);
    if (roundedTarget > baseline * 1.12) memory.timeDebtMs = Math.min(max * 2.2, (Number(memory.timeDebtMs) || 0) + (roundedTarget - baseline) * 0.42);
    else if (context.forcedMove) memory.timeDebtMs = Math.max(0, (Number(memory.timeDebtMs) || 0) - min * 0.18);
    memory.lastTargetDelayMs = roundedTarget;
    const output = {
      targetMs: roundedTarget,
      waitMs: Math.max(0, roundedTarget - (Number(result.elapsedMs) || 0))
    };
    const budget = clockBudget(settings, state, context);
    if (budget) output.budget = budget;
    return output;
  }

  function createMoveBehavior(settings, memory = {}, random = Math.random) {
    const humanize = settings.humanize !== false;
    const varied = settings.varyMoveTiming !== false;
    const minDrag = clamp(Number(settings.dragMinMs) || 260, 120, 1800);
    const maxDrag = clamp(Number(settings.dragMaxMs) || 620, minDrag, 2200);
    if (!humanize) {
      return {
        humanize: false,
        showCursor: false,
        durationMs: Math.round((minDrag + maxDrag) / 2),
        approachMs: 0,
        hoverMs: 0,
        holdMs: 22,
        destinationPauseMs: 0,
        releaseMs: 25,
        microCorrections: 0,
        pathJitterPx: 0,
        overshootPx: 0
      };
    }

    const pick = (min, max, fixed) => varied ? Math.round(randomBetween(min, max, random)) : fixed;
    let duration = pick(minDrag, maxDrag, Math.round((minDrag + maxDrag) / 2));
    if (varied) duration = Math.round(chooseDistinct(duration, memory.lastDragDurationMs, minDrag, maxDrag, random, 45));
    memory.lastDragDurationMs = duration;

    return {
      humanize: true,
      showCursor: true,
      durationMs: duration,
      approachMs: pick(160, 520, 300),
      hoverMs: pick(55, 230, 120),
      holdMs: pick(45, 150, 82),
      destinationPauseMs: pick(20, 145, 58),
      releaseMs: pick(45, 180, 90),
      microCorrections: varied ? (random() < 0.42 ? 1 : 0) : 1,
      pathJitterPx: varied ? randomBetween(0.45, 1.9, random) : 0.9,
      overshootPx: varied && random() < 0.35 ? randomBetween(2, 9, random) : 3,
      bendRatio: varied ? randomBetween(-0.24, 0.24, random) : 0.12,
      pauseChance: varied ? randomBetween(0.05, 0.2, random) : 0.1
    };
  }

  function buildPath(start, end, options = {}, random = Math.random) {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const duration = clamp(Number(options.durationMs) || 420, 40, 3000);
    const steps = clamp(Math.round(duration / 17), 8, 80);
    const bendRatio = Number.isFinite(Number(options.bendRatio)) ? Number(options.bendRatio) : randomBetween(-0.2, 0.2, random);
    const bend = distance * bendRatio;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.max(1, distance);
    const normal = { x: -dy / length, y: dx / length };
    const jitter = Math.max(0, Number(options.pathJitterPx) || 0);
    const points = [];

    for (let index = 1; index <= steps; index++) {
      const t = index / steps;
      const eased = smoothstep(t);
      const arc = Math.sin(Math.PI * t) * bend;
      const taper = Math.sin(Math.PI * t);
      const noise = index === steps ? 0 : (random() - 0.5) * jitter * taper;
      points.push({
        x: start.x + dx * eased + normal.x * arc + noise,
        y: start.y + dy * eased + normal.y * arc + noise,
        t
      });
    }
    points[points.length - 1] = { x: end.x, y: end.y, t: 1 };
    return points;
  }

  globalThis.VelocityHumanizer = Object.freeze({
    clamp,
    randomBetween,
    chooseMoveDelay,
    createMoveBehavior,
    buildPath
  });
})();
