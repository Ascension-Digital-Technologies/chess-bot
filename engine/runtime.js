import { Position } from './position.js';
import { Search } from './search.js';
import { generateLegal } from './movegen.js';
import { moveToUci } from './move.js';

let sharedSearch = null;
let sharedBits = 18;

function getSearch(hashBits = 18) {
  const bits = Math.max(14, Math.min(20, Number(hashBits) || 18));
  if (!sharedSearch || sharedBits !== bits) {
    sharedBits = bits;
    sharedSearch = new Search(bits);
  }
  return sharedSearch;
}

export function analyzeFen(fen, options = {}) {
  if (typeof fen !== 'string' || !fen.trim()) throw new Error('A valid FEN string is required');

  const position = new Position(fen.trim());
  const legalMoves = generateLegal(position);
  const started = performance.now();
  if (!legalMoves.length) {
    return {
      move: null,
      score: 0,
      depth: 0,
      nodes: 0,
      legalMoves: 0,
      elapsedMs: performance.now() - started,
      turn: position.side === 0 ? 'w' : 'b'
    };
  }

  const maxDepth = Math.max(1, Math.min(12, Number(options.maxDepth) || 4));
  const moveTimeMs = Math.max(25, Math.min(15000, Number(options.moveTimeMs) || 1000));
  const search = getSearch(options.hashBits);
  const result = search.iterative(position, maxDepth, moveTimeMs, () => {});
  const move = result.move ? moveToUci(result.move) : moveToUci(legalMoves[0]);

  return {
    move,
    score: Number(result.score) || 0,
    depth: Number(result.depth) || 0,
    nodes: Number(search.nodes) || 0,
    legalMoves: legalMoves.length,
    elapsedMs: performance.now() - started,
    turn: position.side === 0 ? 'w' : 'b'
  };
}
