import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../page-bridge.js', import.meta.url), 'utf8');

function createBridgeContext() {
  const listeners = new Map();
  class CustomEvent {
    constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
  }
  const contextObject = {
    console,
    setTimeout,
    clearTimeout,
    CustomEvent,
    VelocityVisualBoard: {
      createTracker() { return { reset() {}, update() { throw new Error('not used'); } }; }
    },
    VelocityHumanizer: { buildPath() { return []; } },
    document: {
      createElement() { return { style: {}, appendChild() {}, remove() {}, isConnected: false }; },
      createElementNS() { return { setAttribute() {}, appendChild() {} }; },
      documentElement: { appendChild() {} },
      body: { appendChild() {} }
    },
    addEventListener(type, listener) {
      const group = listeners.get(type) || [];
      group.push(listener);
      listeners.set(type, group);
    },
    dispatchEvent(event) {
      for (const listener of listeners.get(event.type) || []) listener(event);
      return true;
    }
  };
  contextObject.window = contextObject;
  contextObject.globalThis = contextObject;
  contextObject.__VELOCITY_CHESS_EXTENSION_CHANNEL_V3__ = 'test-channel';
  const context = vm.createContext(contextObject);
  vm.runInContext(source, context, { filename: 'page-bridge.js' });
  return context;
}

async function request(context, type, payload = {}) {
  const response = new Promise((resolve) => {
    const listener = (event) => {
      const data = JSON.parse(event.detail);
      if (data.id === 'request-1') resolve(data);
    };
    context.addEventListener('VELOCITY_CHESS_EXTENSION_RESPONSE_V3', listener);
  });
  context.dispatchEvent(new context.CustomEvent('VELOCITY_CHESS_EXTENSION_REQUEST_V3', {
    detail: JSON.stringify({ channel: 'test-channel', id: 'request-1', type, payload })
  }));
  return response;
}

test('black mode suppresses the page Black auto-reply but leaves White available', async () => {
  const context = createBridgeContext();
  let calls = 0;
  const original = async (color) => { calls++; return `page-${color}`; };
  context.makeBestMove = original;

  const started = await request(context, 'SESSION_START', { settings: { side: 'b', suppressPageAutoReply: true } });
  assert.equal(started.ok, true);
  assert.equal(started.result.pageAutoReplySuppressed, true);
  assert.equal(await context.makeBestMove('b'), false);
  assert.equal(calls, 0);
  assert.equal(await context.makeBestMove('w'), 'page-w');
  assert.equal(calls, 1);

  const stopped = await request(context, 'SESSION_STOP');
  assert.equal(stopped.ok, true);
  assert.equal(context.makeBestMove, original);
});

test('both-sides mode suppresses page replies for both colors', async () => {
  const context = createBridgeContext();
  let calls = 0;
  context.makeBestMove = async () => { calls++; return true; };
  await request(context, 'SESSION_START', { settings: { side: 'both', suppressPageAutoReply: true } });
  assert.equal(await context.makeBestMove('w'), false);
  assert.equal(await context.makeBestMove('b'), false);
  assert.equal(calls, 0);
});
