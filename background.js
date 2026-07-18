import { analyzeFen } from './engine/runtime.js';
import { matchAllowedSite, parseAllowedSites } from './lib/allowlist.js';

let allowlistPromise = null;

async function loadAllowlist() {
  if (!allowlistPromise) {
    allowlistPromise = fetch(chrome.runtime.getURL('allowed_sites.txt'))
      .then((response) => {
        if (!response.ok) throw new Error(`Unable to read allowed_sites.txt (${response.status})`);
        return response.text();
      })
      .then(parseAllowedSites)
      .catch((error) => {
        allowlistPromise = null;
        throw error;
      });
  }
  return allowlistPromise;
}

function randomChannel() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

async function isAllowed(url) {
  return matchAllowedSite(url, await loadAllowlist());
}

async function injectPlayer(tabId, url, settings) {
  if (!Number.isInteger(tabId)) throw new Error('No active browser tab was found');
  if (!(await isAllowed(url))) {
    throw new Error('This page is not listed in allowed_sites.txt');
  }

  const channel = randomChannel();
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func: (value) => { globalThis.__VELOCITY_CHESS_EXTENSION_CHANNEL__ = value; },
    args: [channel]
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    files: ['visual-board.js']
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    files: ['page-bridge.js']
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'ISOLATED',
    files: ['content-script.js']
  });
  await chrome.tabs.sendMessage(tabId, {
    type: 'VELOCITY_START',
    channel,
    settings
  });
  return { ok: true, channel };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return undefined;

  if (message.type === 'VELOCITY_CHECK_ALLOWED') {
    isAllowed(message.url)
      .then((allowed) => sendResponse({ ok: true, allowed }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'VELOCITY_START_ACTIVE_TAB') {
    injectPlayer(message.tabId, message.url, message.settings || {})
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'VELOCITY_ANALYZE') {
    try {
      const result = analyzeFen(message.fen, message.options || {});
      sendResponse({ ok: true, result });
    } catch (error) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
    return false;
  }

  if (message.type === 'VELOCITY_STOP_TAB' && Number.isInteger(message.tabId)) {
    chrome.tabs.sendMessage(message.tabId, { type: 'VELOCITY_STOP' })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return undefined;
});
