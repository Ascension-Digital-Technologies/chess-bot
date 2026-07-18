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
