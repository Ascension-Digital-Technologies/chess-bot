# Changelog

All notable project changes are documented here.

## [0.4.3] - 2026-07-18

### Added

- Automatic live-board tracker reseeding when complex animations or tab suspension skip multiple visual transitions.
- Six-attempt restart bootstrap that waits for a stable rendered board before giving up.
- Consecutive-failure recovery accounting with lifetime recovery telemetry.
- Low-confidence orientation fallback so a stable board never fails solely because a turn label is absent.

### Changed

- Stable-frame detection now polls for up to 1.4 seconds instead of relying on two short fixed animation delays.
- The recovery budget resets after every successful board read or completed move, allowing future recoveries throughout long games.
- Mid-game Stop → Start always rebuilds from the current rendered placement and conservatively clears unprovable en-passant and castling history.

## [0.4.2] - 2026-07-18

### Added

- Per-game fatigue, confidence, and tilt state.
- Familiar-position memory for faster repeated-position responses.
- Surprise-aware thinking time based on evaluation swings.
- Skill-specific mistake archetypes instead of generic random inaccuracies.
- Rare complexity-sensitive hesitation behavior.
- Local in-memory telemetry for move rank, score loss, timing, complexity, and fatigue.

## [0.4.1] - 2026-07-18

### Added

- Hard visual-state reconstruction on every Stop → Start cycle.
- Bounded self-recovery for transient board animation, tracker, move-acceptance, and visual timeout failures.
- Recovery status and counters exposed through the controller status API.

### Fixed

- Restarting mid-game no longer reuses stale page-side board history or snapshots.
- The page cursor and visual tracker are fully discarded before a restarted session reads the live position.

## 0.4.0

- Added seven selectable skill levels from Beginner through Maximum.
- Added ranked multi-candidate engine analysis for human-like move selection.
- Added Balanced, Aggressive, Tactical, Positional, and Defensive playing styles.
- Added Natural, Fast, Careful, and Highly Varied behavior profiles.
- Added stable per-game personality seeds for consistent timing, accuracy, and cursor behavior.
- Added contextual mistake probability based on legal-move count and candidate closeness.
- Kept Maximum mode on the engine's strongest single-candidate path.

## 0.3.5

- Added stateful Black-side turn bootstrap for boards without explicit turn labels.
- Combined page hints, initial-position rules, opening activity, player-side detection, and board deltas.
- Preserved message-free direct controller architecture.

## 0.3.4

- Removed background service-worker and Chrome message-bus dependencies.
- Bundled engine execution into the injected isolated controller.

## 0.3.3

- Replaced page-control messaging with direct script execution.
- Added stale-controller replacement after extension reloads.

## 0.3.2

- Added automatic local-player side detection.

## 0.3.1

- Added 1m, 3m, 5m, and 10m match presets.
- Added startup hardening and retained manual timing controls.

## 0.3.0

- Added humanized movement and per-move timing variation.

## 0.2.0

- Added visual board reconstruction without requiring FEN.

## 0.1.0

- Initial local Velocity Chess Chrome extension.
