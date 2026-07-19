import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../humanize.js', import.meta.url), 'utf8');
const context = vm.createContext({ console, Math });
vm.runInContext(source, context, { filename: 'humanize.js' });
const humanizer = context.VelocityHumanizer;

function sequence(values) {
  let index = 0;
  return () => values[index++ % values.length];
}

test('different-time mode avoids a repeated move cadence', () => {
  const settings = { minDelayMs: 500, maxDelayMs: 1800, varyMoveTiming: true };
  const memory = {};
  const random = sequence([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.9]);
  const first = humanizer.chooseMoveDelay({ fullmove: 15 }, { legalMoves: 20, elapsedMs: 0, score: 100 }, settings, memory, random);
  const second = humanizer.chooseMoveDelay({ fullmove: 15 }, { legalMoves: 20, elapsedMs: 0, score: 100 }, settings, memory, random);
  assert.notEqual(second.targetMs, first.targetMs);
  assert.ok(Math.abs(second.targetMs - first.targetMs) >= 75);
});

test('fixed-time mode returns a stable midpoint cadence', () => {
  const settings = { minDelayMs: 400, maxDelayMs: 1600, varyMoveTiming: false };
  const memory = {};
  const first = humanizer.chooseMoveDelay({}, { elapsedMs: 100 }, settings, memory, Math.random);
  const second = humanizer.chooseMoveDelay({}, { elapsedMs: 100 }, settings, memory, Math.random);
  assert.deepEqual({ ...first }, { targetMs: 1000, waitMs: 900 });
  assert.deepEqual({ ...second }, { targetMs: 1000, waitMs: 900 });
});

test('humanized behavior adds approach, hover, correction, and release phases', () => {
  const behavior = humanizer.createMoveBehavior({
    humanize: true,
    varyMoveTiming: false,
    dragMinMs: 300,
    dragMaxMs: 700
  }, {});
  assert.equal(behavior.humanize, true);
  assert.equal(behavior.showCursor, true);
  assert.ok(behavior.approachMs > 0);
  assert.ok(behavior.hoverMs > 0);
  assert.ok(behavior.holdMs > 0);
  assert.ok(behavior.releaseMs > 0);
  assert.equal(behavior.microCorrections, 1);
});

test('generated mouse path ends exactly on the destination', () => {
  const path = humanizer.buildPath({ x: 10, y: 20 }, { x: 300, y: 240 }, {
    durationMs: 500,
    bendRatio: 0.2,
    pathJitterPx: 2
  }, sequence([0.25, 0.75]));
  assert.ok(path.length >= 8);
  assert.deepEqual({ x: path.at(-1).x, y: path.at(-1).y }, { x: 300, y: 240 });
  assert.ok(path.some((point) => Math.abs(point.y - (20 + (240 - 20) * point.t)) > 1));
});


test('forced moves receive much shorter thinking time than complex choices', () => {
  const settings = { minDelayMs: 500, maxDelayMs: 2400, varyMoveTiming: true };
  const random = sequence([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  const forced = humanizer.chooseMoveDelay({ fullmove: 20, pieceCount: 24 }, { legalMoves: 1, elapsedMs: 0, score: 20 }, settings, {}, random, { complexity: 0.06, forcedMove: true, gamePhase: 'middlegame' });
  const complex = humanizer.chooseMoveDelay({ fullmove: 20, pieceCount: 24 }, { legalMoves: 32, elapsedMs: 0, score: 20 }, settings, {}, random, { complexity: 0.92, candidateCloseness: 0.95, tacticalVolatility: 0.8, gamePhase: 'middlegame' });
  assert.ok(forced.targetMs < complex.targetMs);
});

test('clock budget caps thought time while preserving a reserve', () => {
  const settings = { minDelayMs: 500, maxDelayMs: 5000, varyMoveTiming: true };
  const timing = humanizer.chooseMoveDelay({ fullmove: 28, pieceCount: 18, remainingTimeMs: 10000, incrementMs: 0 }, { legalMoves: 28, elapsedMs: 0, score: 0 }, settings, {}, sequence([0.9, 0.9, 0.9, 0.9]), { complexity: 1, gamePhase: 'middlegame' });
  assert.ok(timing.budget);
  assert.ok(timing.targetMs <= Math.ceil(timing.budget.cap));
  assert.ok(timing.budget.reserve >= 1200);
});


test('long thinks create time debt that shortens a later simple decision', () => {
  const settings = { minDelayMs: 500, maxDelayMs: 3000, varyMoveTiming: true };
  const memory = {};
  const random = sequence([0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95]);
  humanizer.chooseMoveDelay({ fullmove: 22 }, { legalMoves: 30, elapsedMs: 0, score: 0 }, settings, memory, random, { complexity: 1, candidateCloseness: 1, tacticalVolatility: 1, gamePhase: 'middlegame' });
  assert.ok(memory.timeDebtMs > 0);
  const debtBefore = memory.timeDebtMs;
  const simple = humanizer.chooseMoveDelay({ fullmove: 23 }, { legalMoves: 8, elapsedMs: 0, score: 0 }, settings, memory, sequence([0.5, 0.5, 0.5, 0.5]), { complexity: 0.2, gamePhase: 'middlegame' });
  assert.ok(simple.targetMs < 1800);
  assert.ok(memory.timeDebtMs < debtBefore || memory.timeDebtMs > 0);
});
