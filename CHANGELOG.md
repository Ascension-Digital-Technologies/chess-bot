# Changelog

All notable project changes are documented here.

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
