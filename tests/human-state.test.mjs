import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function loadModel() {
  const context = vm.createContext({ globalThis: {}, Math, Date, Map });
  context.globalThis = context;
  vm.runInContext(readFileSync(new URL('../skill-levels.js', import.meta.url), 'utf8'), context);
  return context.VelocitySkillModel;
}

test('human state accumulates fatigue and tracks evaluation shock', () => {
  const model = loadModel();
  const state = model.createHumanState();
  model.updateHumanState(state, { positionKey: 'a', move: 'e2e4', score: 80, complexity: 0.8 });
  model.updateHumanState(state, { positionKey: 'b', move: 'g1f3', score: -180, complexity: 0.9 });
  assert.equal(state.moveNumber, 2);
  assert.ok(state.fatigue > 0);
  assert.ok(state.tilt > 0);
  assert.ok(state.confidence < 0);
});

test('familiar positions reuse the learned move', () => {
  const model = loadModel();
  const human = model.createHumanState();
  human.familiarPositions.set('repeat', 'd2d4');
  const personality = model.createPersonality('familiar');
  const result = { legalMoves: 3, candidates: [
    { move: 'e2e4', score: 80 }, { move: 'd2d4', score: 70 }, { move: 'g1f3', score: 60 }
  ] };
  const decision = model.chooseMove(result, { positionKey: 'repeat' }, { skillLevel: 'club', playStyle: 'balanced' }, personality, human);
  assert.equal(decision.move, 'd2d4');
  assert.equal(decision.context.familiar, true);
});

test('maximum mode remains strongest-move only with human state present', () => {
  const model = loadModel();
  const result = { legalMoves: 2, candidates: [{ move: 'e2e4', score: 100 }, { move: 'd2d4', score: 20 }] };
  const decision = model.chooseMove(result, {}, { skillLevel: 'maximum', playStyle: 'tactical' }, model.createPersonality('max'), model.createHumanState());
  assert.equal(decision.move, 'e2e4');
});
