(() => {
  'use strict';
  if (globalThis.__VELOCITY_CHESS_PAGE_BRIDGE_INSTALLED__) return;
  globalThis.__VELOCITY_CHESS_PAGE_BRIDGE_INSTALLED__ = true;

  const REQUEST_EVENT = 'VELOCITY_CHESS_EXTENSION_REQUEST';
  const RESPONSE_EVENT = 'VELOCITY_CHESS_EXTENSION_RESPONSE';
  const visual = globalThis.VelocityVisualBoard;
  if (!visual) throw new Error('Velocity visual board reader was not loaded');

  const tracker = visual.createTracker();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let latestSnapshot = null;
  let latestState = null;

  function currentChannel() {
    return String(globalThis.__VELOCITY_CHESS_EXTENSION_CHANNEL__ || '');
  }

  function adapterHints() {
    try {
      const adapter = globalThis.VelocityChessAdapter;
      if (!adapter || typeof adapter.getVisualHints !== 'function') return {};
      const hints = adapter.getVisualHints();
      return hints && typeof hints === 'object' ? hints : {};
    } catch (_) {
      return {};
    }
  }

  async function stableSnapshot() {
    let snapshot = visual.scan(document);
    if (!latestSnapshot || snapshot.key === latestSnapshot.key) return snapshot;
    await sleep(70);
    let confirmation = visual.scan(document);
    if (confirmation.key === snapshot.key) return confirmation;
    await sleep(70);
    snapshot = visual.scan(document);
    if (snapshot.key !== confirmation.key) throw new Error('The visual chessboard is still animating');
    return snapshot;
  }

  async function readPageState() {
    const snapshot = await stableSnapshot();
    const domHints = visual.readHints(document, snapshot);
    const customHints = adapterHints();
    latestSnapshot = snapshot;
    latestState = tracker.update(snapshot, {
      turn: customHints.turn === 'w' || customHints.turn === 'b' ? customHints.turn : domHints.turn,
      turnSource: customHints.turn ? 'VelocityChessAdapter.getVisualHints' : domHints.turnSource,
      gameOver: Boolean(customHints.gameOver || domHints.gameOver)
    });
    return latestState;
  }

  function explicitSquareElement(square) {
    const root = latestSnapshot?.root || visual.findBoardRoot(document) || document;
    const escaped = CSS.escape(square);
    return root.querySelector(`.square-${escaped}, [data-square="${escaped}"], [data-cell="${escaped}"], [data-coord="${escaped}"]`);
  }

  function pointFor(element) {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function squarePoint(square) {
    if (!latestSnapshot) throw new Error('The visual board has not been scanned yet');
    const explicit = explicitSquareElement(square);
    if (explicit) return pointFor(explicit);
    const point = visual.pointForSquare(latestSnapshot.rootRect, square, latestSnapshot.orientation);
    if (!point) throw new Error(`Unable to locate visual square ${square}`);
    return point;
  }

  function squareTarget(square) {
    const explicit = explicitSquareElement(square);
    if (explicit) return explicit;
    const point = squarePoint(square);
    return document.elementFromPoint(point.x, point.y) || latestSnapshot?.root || document.body;
  }

  function sourcePiece(square) {
    if (!latestSnapshot) throw new Error('The visual board has not been scanned yet');
    const element = latestSnapshot.elements.get(square);
    if (element) return element;
    const cell = explicitSquareElement(square);
    return cell?.querySelector('[data-piece], [data-chess-piece], piece, .piece, [class*="piece-"], img') || cell;
  }

  function mouse(type, point, buttons = 0) {
    return new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: point.x,
      clientY: point.y,
      screenX: point.x,
      screenY: point.y,
      button: 0,
      buttons
    });
  }

  function createTransfer(from) {
    try {
      const transfer = new DataTransfer();
      transfer.effectAllowed = 'move';
      transfer.dropEffect = 'move';
      transfer.setData('text/plain', from);
      return transfer;
    } catch (_) {
      const values = new Map([['text/plain', from]]);
      return {
        effectAllowed: 'move',
        dropEffect: 'move',
        files: [],
        items: [],
        types: ['text/plain'],
        setData(type, value) { values.set(type, String(value)); },
        getData(type) { return values.get(type) || ''; },
        clearData(type) { if (type) values.delete(type); else values.clear(); }
      };
    }
  }

  function drag(type, point, transfer) {
    try {
      return new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: point.x,
        clientY: point.y,
        screenX: point.x,
        screenY: point.y,
        dataTransfer: transfer
      });
    } catch (_) {
      const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
      Object.defineProperties(event, {
        clientX: { value: point.x }, clientY: { value: point.y },
        screenX: { value: point.x }, screenY: { value: point.y },
        dataTransfer: { value: transfer }
      });
      return event;
    }
  }

  function pointer(type, point, buttons = 0) {
    if (typeof PointerEvent !== 'function') return null;
    return new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      clientX: point.x,
      clientY: point.y,
      screenX: point.x,
      screenY: point.y,
      button: 0,
      buttons
    });
  }

  function emit(element, type, point, buttons) {
    const pointerType = ({ mouseover: 'pointerover', mousedown: 'pointerdown', mousemove: 'pointermove', mouseup: 'pointerup' })[type];
    const pointerEvent = pointerType ? pointer(pointerType, point, buttons) : null;
    if (pointerEvent) element.dispatchEvent(pointerEvent);
    element.dispatchEvent(mouse(type, point, buttons));
  }

  async function humanDrag(from, to, behavior = {}) {
    await readPageState();
    const piece = sourcePiece(from);
    if (!piece) throw new Error(`Unable to find the visual piece on ${from}`);
    const start = pointFor(piece);
    const end = squarePoint(to);
    const target = squareTarget(to);
    const duration = Math.max(120, Math.min(1200, Number(behavior.durationMs) || 420));
    const steps = Math.max(7, Math.min(30, Math.round(duration / 28)));
    const bend = (Math.random() - 0.5) * Math.min(45, Math.abs(end.x - start.x) + Math.abs(end.y - start.y));

    const transfer = createTransfer(from);
    emit(piece, 'mouseover', start, 0);
    emit(piece, 'mousedown', start, 1);
    piece.dispatchEvent(drag('dragstart', start, transfer));
    await sleep(35 + Math.random() * 55);
    let previousOver = null;

    for (let index = 1; index <= steps; index++) {
      const t = index / steps;
      const ease = t * t * (3 - 2 * t);
      const arc = Math.sin(Math.PI * t) * bend;
      const jitter = index === steps ? 0 : (Math.random() - 0.5) * 2.4;
      const point = {
        x: start.x + (end.x - start.x) * ease + arc * 0.18 + jitter,
        y: start.y + (end.y - start.y) * ease - arc * 0.12 + jitter
      };
      const over = document.elementFromPoint(point.x, point.y) || document;
      emit(over, 'mousemove', point, 1);
      if (over !== previousOver) {
        if (previousOver) previousOver.dispatchEvent(drag('dragleave', point, transfer));
        over.dispatchEvent(drag('dragenter', point, transfer));
        previousOver = over;
      }
      over.dispatchEvent(drag('dragover', point, transfer));
      await sleep(duration / steps);
    }
    target.dispatchEvent(drag('dragover', end, transfer));
    target.dispatchEvent(drag('drop', end, transfer));
    piece.dispatchEvent(drag('dragend', end, transfer));
    emit(target, 'mouseup', end, 0);
    await sleep(180);
  }

  async function clickMove(from, to) {
    await readPageState();
    const source = sourcePiece(from) || explicitSquareElement(from) || squareTarget(from);
    const target = explicitSquareElement(to) || squareTarget(to);
    const sourcePoint = squarePoint(from);
    const targetPoint = squarePoint(to);
    emit(source, 'click', sourcePoint, 0);
    await sleep(90 + Math.random() * 120);
    emit(target, 'click', targetPoint, 0);
  }

  async function playMove(payload) {
    const uci = String(payload?.move || '').toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw new Error(`Invalid UCI move: ${uci}`);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci[4] || 'q';

    if (globalThis.VelocityChessAdapter && typeof globalThis.VelocityChessAdapter.playMove === 'function') {
      await globalThis.VelocityChessAdapter.playMove({ from, to, promotion, uci, behavior: payload.behavior || {} });
      return { method: 'VelocityChessAdapter' };
    }

    const before = (await readPageState()).positionKey;
    await humanDrag(from, to, payload.behavior || {});
    await sleep(300);
    let after = '';
    try { after = (await readPageState()).positionKey; } catch (_) {}
    if (after && after !== before) return { method: 'visual-human-drag' };

    await clickMove(from, to);
    await sleep(350);
    try { after = (await readPageState()).positionKey; } catch (_) {}
    if (after && after !== before) return { method: 'visual-click-click' };

    if (typeof globalThis.onDrop === 'function') {
      const result = globalThis.onDrop(from, to);
      if (result && typeof result.then === 'function') await result;
      return { method: 'page-drop-handler' };
    }
    throw new Error('The visual chessboard did not accept the simulated move');
  }

  window.addEventListener(REQUEST_EVENT, async (event) => {
    let request;
    try {
      request = JSON.parse(String(event.detail || ''));
      if (!request || request.channel !== currentChannel()) return;
      let result;
      if (request.type === 'GET_STATE') result = await readPageState();
      else if (request.type === 'PLAY_MOVE') result = await playMove(request.payload || {});
      else throw new Error(`Unknown bridge request: ${request.type}`);
      window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, {
        detail: JSON.stringify({ channel: request.channel, id: request.id, ok: true, result })
      }));
    } catch (error) {
      if (!request?.channel || request.channel !== currentChannel()) return;
      window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, {
        detail: JSON.stringify({ channel: request.channel, id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) })
      }));
    }
  });
})();
