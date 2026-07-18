(() => {
  'use strict';
  if (globalThis.__VELOCITY_CHESS_CONTENT_INSTALLED__) return;
  globalThis.__VELOCITY_CHESS_CONTENT_INSTALLED__ = true;

  const REQUEST_EVENT = 'VELOCITY_CHESS_EXTENSION_REQUEST';
  const RESPONSE_EVENT = 'VELOCITY_CHESS_EXTENSION_RESPONSE';
  const session = {
    running: false,
    generation: 0,
    channel: '',
    settings: null,
    lastProcessedPosition: '',
    status: 'Idle',
    lastError: ''
  };
  let requestCounter = 0;
  const pending = new Map();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function bridge(type, payload = {}, timeoutMs = 5000) {
    const id = `${Date.now()}-${++requestCounter}`;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Page bridge timed out during ${type}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timeout });
      window.dispatchEvent(new CustomEvent(REQUEST_EVENT, {
        detail: JSON.stringify({ channel: session.channel, id, type, payload })
      }));
    });
  }

  window.addEventListener(RESPONSE_EVENT, (event) => {
    let response;
    try { response = JSON.parse(String(event.detail || '')); } catch { return; }
    if (!response || response.channel !== session.channel) return;
    const waiter = pending.get(response.id);
    if (!waiter) return;
    pending.delete(response.id);
    clearTimeout(waiter.timeout);
    if (response.ok) waiter.resolve(response.result);
    else waiter.reject(new Error(response.error || 'Unknown page bridge error'));
  });

  function normalizeSettings(input = {}) {
    const minDelayMs = Math.max(100, Math.min(10000, Number(input.minDelayMs) || 450));
    const maxDelayMs = Math.max(minDelayMs, Math.min(15000, Number(input.maxDelayMs) || 1800));
    return {
      side: ['w', 'b', 'both'].includes(input.side) ? input.side : 'b',
      maxDepth: Math.max(1, Math.min(12, Number(input.maxDepth) || 4)),
      moveTimeMs: Math.max(25, Math.min(15000, Number(input.moveTimeMs) || 1000)),
      minDelayMs,
      maxDelayMs,
      dragMinMs: Math.max(120, Math.min(1200, Number(input.dragMinMs) || 260)),
      dragMaxMs: Math.max(120, Math.min(1500, Number(input.dragMaxMs) || 620))
    };
  }

  function shouldPlay(turn, side) {
    return side === 'both' || side === turn;
  }

  function randomBetween(min, max) {
    return min + Math.random() * Math.max(0, max - min);
  }

  function humanTargetDelay(state, result, settings) {
    let target = randomBetween(settings.minDelayMs, settings.maxDelayMs);
    const legal = Number(result.legalMoves) || 0;
    const fullmove = Number(state.fullmove) || 1;
    if (legal <= 1) target *= 0.4;
    else if (legal >= 30) target *= 1.25;
    if (fullmove <= 8) target *= 0.72;
    if (Math.abs(Number(result.score) || 0) < 35) target *= 1.08;
    return Math.max(0, Math.round(target - (Number(result.elapsedMs) || 0)));
  }

  async function readState() {
    return bridge('GET_STATE', {}, 3500);
  }

  async function waitForPositionChange(originalKey, generation, timeoutMs = 7000) {
    const deadline = Date.now() + timeoutMs;
    while (session.running && generation === session.generation && Date.now() < deadline) {
      await sleep(180);
      const state = await readState();
      if (state.positionKey !== originalKey) return state;
    }
    throw new Error('The visual chessboard did not change after the move');
  }

  async function run(generation) {
    while (session.running && generation === session.generation) {
      try {
        const state = await readState();
        session.status = `Watching ${state.turn === 'w' ? 'White' : 'Black'} to move`;
        if (state.gameOver) {
          session.running = false;
          session.status = 'Game over';
          break;
        }
        if (!shouldPlay(state.turn, session.settings.side) || state.positionKey === session.lastProcessedPosition) {
          await sleep(250);
          continue;
        }

        session.status = 'Velocity is thinking…';
        const reply = await chrome.runtime.sendMessage({
          type: 'VELOCITY_ANALYZE',
          fen: state.fen,
          options: {
            maxDepth: session.settings.maxDepth,
            moveTimeMs: session.settings.moveTimeMs,
            hashBits: 18
          }
        });
        if (!reply?.ok) throw new Error(reply?.error || 'Velocity engine request failed');
        const result = reply.result;
        if (!result.move) {
          session.running = false;
          session.status = 'No legal move';
          break;
        }

        const delay = humanTargetDelay(state, result, session.settings);
        session.status = `Playing ${result.move} after ${delay} ms`;
        await sleep(delay);
        if (!session.running || generation !== session.generation) break;

        const latest = await readState();
        if (latest.positionKey !== state.positionKey || latest.turn !== state.turn) continue;

        const dragDuration = Math.round(randomBetween(session.settings.dragMinMs, session.settings.dragMaxMs));
        session.lastProcessedPosition = state.positionKey;
        await bridge('PLAY_MOVE', {
          move: result.move,
          behavior: { durationMs: dragDuration }
        }, 10000);
        await waitForPositionChange(state.positionKey, generation);
        session.lastError = '';
        session.status = `Played ${result.move} · depth ${result.depth} · ${Number(result.nodes || 0).toLocaleString()} nodes`;
        await sleep(220);
      } catch (error) {
        session.lastError = error instanceof Error ? error.message : String(error);
        session.status = `Paused by error: ${session.lastError}`;
        session.running = false;
      }
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'VELOCITY_START') {
      session.running = false;
      session.generation++;
      session.channel = String(message.channel || '');
      session.settings = normalizeSettings(message.settings);
      session.lastProcessedPosition = '';
      session.lastError = '';
      session.running = true;
      session.status = 'Starting…';
      const generation = session.generation;
      void run(generation);
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === 'VELOCITY_STOP') {
      session.running = false;
      session.generation++;
      session.status = 'Stopped';
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === 'VELOCITY_STATUS') {
      sendResponse({
        ok: true,
        running: session.running,
        status: session.status,
        error: session.lastError,
        settings: session.settings
      });
      return false;
    }
    return undefined;
  });
})();
