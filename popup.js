const $ = (selector) => document.querySelector(selector);
let activeTab = null;
let allowed = false;

function settings() {
  return {
    side: $('#side').value,
    maxDepth: Number($('#depth').value),
    moveTimeMs: Number($('#move-time').value),
    minDelayMs: Number($('#min-delay').value),
    maxDelayMs: Number($('#max-delay').value),
    dragMinMs: 260,
    dragMaxMs: 620
  };
}

function show(message, error = false) {
  $('#result').textContent = message;
  $('#result').style.color = error ? '#fda4af' : '#a7f3d0';
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function refresh() {
  activeTab = await getActiveTab();
  const status = $('#site-status');
  if (!activeTab?.id || !activeTab.url) {
    status.textContent = 'No supported active tab.';
    status.className = 'blocked';
    $('#start').disabled = true;
    return;
  }
  const response = await chrome.runtime.sendMessage({ type: 'VELOCITY_CHECK_ALLOWED', url: activeTab.url });
  allowed = Boolean(response?.ok && response.allowed);
  status.textContent = allowed ? 'This page is authorized by allowed_sites.txt.' : 'This page is not in allowed_sites.txt.';
  status.className = allowed ? 'allowed' : 'blocked';
  $('#start').disabled = !allowed;

  if (allowed) {
    try {
      const current = await chrome.tabs.sendMessage(activeTab.id, { type: 'VELOCITY_STATUS' });
      if (current?.ok) show(current.status, Boolean(current.error));
    } catch (_) {}
  }
}

$('#start').addEventListener('click', async () => {
  if (!activeTab?.id || !allowed) return;
  show('Injecting the local engine…');
  const response = await chrome.runtime.sendMessage({
    type: 'VELOCITY_START_ACTIVE_TAB',
    tabId: activeTab.id,
    url: activeTab.url,
    settings: settings()
  });
  show(response?.ok ? 'Velocity is now watching the game.' : response?.error || 'Unable to start.', !response?.ok);
});

$('#stop').addEventListener('click', async () => {
  if (!activeTab?.id) return;
  const response = await chrome.runtime.sendMessage({ type: 'VELOCITY_STOP_TAB', tabId: activeTab.id });
  show(response?.ok ? 'Stopped.' : response?.error || 'Unable to stop.', !response?.ok);
});

void refresh().catch((error) => show(error.message, true));
