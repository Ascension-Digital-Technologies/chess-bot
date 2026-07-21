import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('manifest has no background service worker', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.version, '0.10.0');
  assert.equal('background' in manifest, false);
});

test('extension control path contains no Chrome messaging APIs', () => {
  const source = ['popup.js', 'content-script.js', 'page-bridge.js', 'manifest.json']
    .map(read)
    .join('\n');
  assert.doesNotMatch(source, /(?:runtime|tabs)\.sendMessage/);
  assert.doesNotMatch(source, /runtime\.onMessage/);
  assert.doesNotMatch(source, /service_worker/);
});

test('engine is bundled for isolated-world execution', () => {
  const bundle = read('engine-bundle.js');
  assert.match(bundle, /VelocityChessEngine/);
  assert.match(bundle, /analyzeFen/);
  assert.doesNotMatch(bundle, /^\s*import\s/m);
});

test('popup injects engine and invokes direct controller', () => {
  const popup = read('popup.js');
  assert.match(popup, /engine-bundle\.js/);
  assert.match(popup, /chrome\.scripting\.executeScript/);
  assert.match(popup, /__VELOCITY_CHESS_CONTROLLER_V090__/);
});
