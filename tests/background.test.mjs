import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const listeners = [];
const injections = [];
const tabMessages = [];
const root = resolve(import.meta.dirname, '..');

globalThis.chrome = {
  runtime: {
    getURL(path) { return pathToFileURL(resolve(root, path)).href; },
    onMessage: { addListener(listener) { listeners.push(listener); } }
  },
  scripting: { executeScript: async (request) => { injections.push(request); return []; } },
  tabs: { sendMessage: async (tabId, payload) => { tabMessages.push({ tabId, payload }); return { ok: true }; } }
};

globalThis.fetch = async (url) => {
  const text = await readFile(new URL(url), 'utf8');
  return { ok: true, status: 200, text: async () => text };
};

await import('../background.js');
const listener = listeners[0];

function message(payload) {
  return new Promise((resolvePromise, reject) => {
    let settled = false;
    const sendResponse = (value) => {
      settled = true;
      resolvePromise(value);
    };
    try {
      const asyncResponse = listener(payload, {}, sendResponse);
      if (asyncResponse !== true && !settled) resolvePromise(undefined);
      if (asyncResponse === true) setTimeout(() => {
        if (!settled) reject(new Error('Background response timed out'));
      }, 1000);
    } catch (error) {
      reject(error);
    }
  });
}

test('background performs allowlist checks', async () => {
  const allowed = await message({ type: 'VELOCITY_CHECK_ALLOWED', url: 'http://localhost:8080/game' });
  const blocked = await message({ type: 'VELOCITY_CHECK_ALLOWED', url: 'https://blocked.example/game' });
  assert.deepEqual(allowed, { ok: true, allowed: true });
  assert.deepEqual(blocked, { ok: true, allowed: false });
});

test('background runs the packaged Velocity engine', async () => {
  const reply = await message({
    type: 'VELOCITY_ANALYZE',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    options: { maxDepth: 2, moveTimeMs: 100, hashBits: 16 }
  });
  assert.equal(reply.ok, true);
  assert.match(reply.result.move, /^[a-h][1-8][a-h][1-8][qrbn]?$/);
  assert.equal(reply.result.legalMoves, 20);
});


test('background injects the visual reader before the page bridge', async () => {
  injections.length = 0;
  tabMessages.length = 0;
  const reply = await message({
    type: 'VELOCITY_START_ACTIVE_TAB',
    tabId: 42,
    url: 'http://localhost:8080/game',
    settings: { side: 'b' }
  });
  assert.equal(reply.ok, true);
  assert.deepEqual(injections.map((request) => request.files), [
    undefined,
    ['visual-board.js'],
    ['page-bridge.js'],
    ['content-script.js']
  ]);
  assert.equal(tabMessages.at(-1).payload.type, 'VELOCITY_START');
});
