(() => {
  'use strict';
  const CONTROLLER_KEY = '__VELOCITY_CHESS_CONTROLLER_V035__';
  const previousController = globalThis[CONTROLLER_KEY];
  if (previousController && typeof previousController.dispose === 'function') {
    try { previousController.dispose(); } catch (_) {}
  }

  const REQUEST_EVENT = 'VELOCITY_CHESS_EXTENSION_REQUEST_V035';
  const RESPONSE_EVENT = 'VELOCITY_CHESS_EXTENSION_RESPONSE_V035';
  const humanizer = globalThis.VelocityHumanizer;
  if (!humanizer) throw new Error('Velocity humanization module was not loaded');

  const session = {
    running: false,
    generation: 0,
    channel: '',
    settings: null,
    timingMemory: {},
    lastProcessedPosition: '',
    detectedSide: '',
    detectedSideSource: '',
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

  function handleBridgeResponse(event) {
    let response;
    try { response = JSON.parse(String(event.detail || '')); } catch { return; }
    if (!response || response.channel !== session.channel) return;
    const waiter = pending.get(response.id);
    if (!waiter) return;
    pending.delete(response.id);
    clearTimeout(waiter.timeout);
    if (response.ok) waiter.resolve(response.result);
    else waiter.reject(new Error(response.error || 'Unknown page bridge error'));
  }

  window.addEventListener(RESPONSE_EVENT, handleBridgeResponse);

  function normalizeSettings(input = {}) {
    const minDelayMs = Math.max(100, Math.min(10000, Number(input.minDelayMs) || 450));
    const maxDelayMs = Math.max(minDelayMs, Math.min(15000, Number(input.maxDelayMs) || 1800));
    const dragMinMs = Math.max(120, Math.min(1800, Number(input.dragMinMs) || 260));
    const dragMaxMs = Math.max(dragMinMs, Math.min(2200, Number(input.dragMaxMs) || 620));
    return {
      matchMode: ['1m', '3m', '5m', '10m', 'custom'].includes(input.matchMode) ? input.matchMode : '5m',
      side: ['auto', 'w', 'b', 'both'].includes(input.side) ? input.side : 'auto',
      maxDepth: Math.max(1, Math.min(12, Number(input.maxDepth) || 4)),
      moveTimeMs: Math.max(25, Math.min(15000, Number(input.moveTimeMs) || 1000)),
      minDelayMs,
      maxDelayMs,
      dragMinMs,
      dragMaxMs,
      humanize: input.humanize !== false,
      varyMoveTiming: input.varyMoveTiming !== false
    };
  }

  function resolvePlayingSide(state) {
    if (session.settings.side !== 'auto') return session.settings.side;
    if (session.detectedSide === 'w' || session.detectedSide === 'b') return session.detectedSide;
    if (state.playerSide === 'w' || state.playerSide === 'b') {
      session.detectedSide = state.playerSide;
      session.detectedSideSource = state.playerSideSource || 'visual-board';
      return session.detectedSide;
    }
    return null;
  }

  function shouldPlay(turn, side) {
    return side === 'both' || side === turn;
  }

  async function readState() {
    return bridge('GET_STATE', {}, 3500);
  }

  async function waitForPositionChange(originalKey, generation, timeoutMs = 8000) {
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
        const playingSide = resolvePlayingSide(state);
        if (!playingSide) {
          session.status = 'Detecting your side from the visual board…';
          await sleep(250);
          continue;
        }
        const sideLabel = playingSide === 'both' ? 'both sides' : playingSide === 'w' ? 'White' : 'Black';
        const autoLabel = session.settings.side === 'auto' ? `Auto-detected ${sideLabel}` : `Playing ${sideLabel}`;
        session.status = `${autoLabel} · ${state.turn === 'w' ? 'White' : 'Black'} to move · ${session.settings.matchMode}`;
        if (state.gameOver) {
          session.running = false;
          session.status = 'Game over';
          break;
        }
        if (!shouldPlay(state.turn, playingSide) || state.positionKey === session.lastProcessedPosition) {
          await sleep(250);
          continue;
        }

        session.status = 'Velocity is thinking…';
        const engine = globalThis.VelocityChessEngine;
        if (!engine || typeof engine.analyzeFen !== 'function') {
          throw new Error('Velocity engine bundle was not loaded');
        }
        const result = engine.analyzeFen(state.fen, {
          maxDepth: session.settings.maxDepth,
          moveTimeMs: session.settings.moveTimeMs,
          hashBits: 18
        });
        if (!result.move) {
          session.running = false;
          session.status = 'No legal move';
          break;
        }

        const timing = humanizer.chooseMoveDelay(state, result, session.settings, session.timingMemory);
        const behavior = humanizer.createMoveBehavior(session.settings, session.timingMemory);
        session.status = `Playing ${result.move} after ${timing.waitMs} ms`;
        await sleep(timing.waitMs);
        if (!session.running || generation !== session.generation) break;

        const latest = await readState();
        if (latest.positionKey !== state.positionKey || latest.turn !== state.turn) continue;

        session.lastProcessedPosition = state.positionKey;
        await bridge('PLAY_MOVE', { move: result.move, behavior }, 12000);
        await waitForPositionChange(state.positionKey, generation);
        session.lastError = '';
        session.status = `Played ${result.move} · depth ${result.depth} · ${Number(result.nodes || 0).toLocaleString()} nodes`;
        await sleep(session.settings.humanize ? behavior.releaseMs : 120);
      } catch (error) {
        session.lastError = error instanceof Error ? error.message : String(error);
        session.status = `Paused by error: ${session.lastError}`;
        session.running = false;
      }
    }
  }

  function startController(channel, inputSettings = {}) {
    session.running = false;
    session.generation++;
    session.channel = String(channel || '');
    session.settings = normalizeSettings(inputSettings);
    session.timingMemory = {};
    session.lastProcessedPosition = '';
    session.detectedSide = '';
    session.detectedSideSource = '';
    session.lastError = '';
    session.running = true;
    session.status = 'Starting…';
    const generation = session.generation;
    void run(generation);
    return { ok: true };
  }

  function stopController() {
    session.running = false;
    session.generation++;
    session.status = 'Stopped';
    return { ok: true };
  }

  function controllerStatus() {
    return {
      ok: true,
      running: session.running,
      status: session.status,
      error: session.lastError,
      settings: session.settings,
      detectedSide: session.detectedSide,
      detectedSideSource: session.detectedSideSource
    };
  }

  function disposeController() {
    stopController();
    window.removeEventListener(RESPONSE_EVENT, handleBridgeResponse);
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timeout);
      try { waiter.reject(new Error('Velocity page controller was replaced')); } catch (_) {}
    }
    pending.clear();
    if (globalThis[CONTROLLER_KEY] === controller) delete globalThis[CONTROLLER_KEY];
  }

  const controller = Object.freeze({
    start: startController,
    stop: stopController,
    status: controllerStatus,
    dispose: disposeController
  });
  globalThis[CONTROLLER_KEY] = controller;
})();
