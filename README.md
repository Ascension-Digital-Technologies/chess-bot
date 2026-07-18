# Velocity Chess Visual Web Player

A standalone Chrome Manifest V3 extension that **reads the rendered chessboard visually from the webpage DOM**, reconstructs the position locally, runs Velocity Chess locally, and interacts only with explicitly authorized webpages.

## What changed in v0.2.0

The webpage no longer needs to expose FEN, a JavaScript game object, or an engine API. The extension now:

- locates the visible chessboard automatically;
- identifies pieces from DOM attributes, classes, image names, accessible labels, or Unicode symbols;
- maps pieces to squares from square labels or their physical position inside the board;
- detects white/black board orientation;
- reconstructs an internal engine position from the visual layout;
- tracks move-to-move visual changes to preserve turn, castling rights, en passant, and move counters;
- drags or clicks pieces using the visible square coordinates.

The generated FEN exists only as a private internal interchange format for the bundled Velocity engine. **Your webpage does not need to provide FEN.**

## Important history rule

A single visual frame cannot prove whether a king or rook moved earlier and returned, or whether en passant is currently legal. For complete chess history, start the extension at the beginning of the game. It then watches every visual move and maintains those rights correctly.

When started from a non-initial position, it conservatively disables castling unless history is known. The page must visibly indicate whose turn it is through a turn label, active clock, `data-turn`-style attribute, or draggable pieces.

## Supported visual board styles

The detector supports common DOM-rendered boards, including:

- Chessboard.js square classes such as `.square-e4`;
- numeric square classes such as `.square-52`;
- elements with `data-square="e4"`;
- positioned piece elements inside a square board;
- piece labels such as `wP`, `black-knight`, `white queen`, image filenames, and Unicode chess symbols;
- white- and black-oriented boards.

A board drawn as one opaque `<canvas>` or a single screenshot is not DOM-readable. That board should expose piece elements or square overlays for reliable operation.

## Optional adapter

No adapter is required. A webpage may optionally provide move submission or visual hints without exposing FEN:

```js
window.VelocityChessAdapter = {
  getVisualHints() {
    return {
      turn: currentPlayer === 'black' ? 'b' : 'w',
      gameOver: Boolean(gameFinished)
    };
  },
  async playMove({ from, to, promotion }) {
    await submitMove({ from, to, promotion });
  }
};
```

## Security model

- No Venom runtime, API, server, or remote engine connection.
- No broad host permissions.
- `activeTab` grants temporary access only after the user presses **Start**.
- `allowed_sites.txt` is checked before script injection.
- Global patterns such as `https://*/*` are rejected.
- All engine and visual-reader code is packaged locally with the extension.

## Install

1. Edit `allowed_sites.txt` and add the exact production chess page or domain pattern.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked**.
5. Select this folder.
6. Open an allowed chess page at the beginning of a game.
7. Click the extension, choose settings, and press **Start**.

After changing `allowed_sites.txt`, press **Reload** on the extension card.

## Human-style timing

The extension varies thinking delay, cursor path, drag duration, opening response speed, and forced-move response speed. It does not intentionally weaken the selected Velocity move; lower the depth or search budget for a weaker player.

## Development checks

```bash
node --test tests/*.test.mjs
node --check background.js
node --check content-script.js
node --check visual-board.js
node --check page-bridge.js
node --check popup.js
```

## License

The bundled Velocity Chess source is MIT licensed. Use this extension only on webpages you own or are explicitly authorized to automate.
