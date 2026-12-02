(() => {
  'use strict';

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    scrollMode: 'native',
    snapDuration: 480,
    topPadding: 2,
    minPeekPx: 4,
    cooldownMs: 0,
    skipAds: true,
    altBypass: true,
    fastScrollBypass: true
  });

  const api = globalThis.browser ?? globalThis.chrome;

  const els = {
    enabled: document.getElementById('enabled'),
    tabStatus: document.getElementById('tabStatus'),
    statusBadge: document.getElementById('statusBadge'),
    modeNative: document.getElementById('modeNative'),
    modeSmooth: document.getElementById('modeSmooth'),
    modeInstant: document.getElementById('modeInstant'),
    durationRow: document.getElementById('durationRow'),
    snapDuration: document.getElementById('snapDuration'),
    snapDurationVal: document.getElementById('snapDurationVal'),
    topPadding: document.getElementById('topPadding'),
    topPaddingVal: document.getElementById('topPaddingVal'),
    minPeekPx: document.getElementById('minPeekPx'),
    minPeekPxVal: document.getElementById('minPeekPxVal'),
    cooldownMs: document.getElementById('cooldownMs'),
    cooldownMsVal: document.getElementById('cooldownMsVal'),
    fastScrollBypass: document.getElementById('fastScrollBypass'),
    skipAds: document.getElementById('skipAds'),
    altBypass: document.getElementById('altBypass'),
    btnReset: document.getElementById('btnReset')
  };

  let currentSettings = { ...DEFAULT_SETTINGS };

  const SLIDERS = [
    { key: 'snapDuration', unit: 'ms' },
    { key: 'topPadding', unit: 'px' },
    { key: 'minPeekPx', unit: 'px' },
    { key: 'cooldownMs', unit: 'ms' }
  ];

  function renderSettings(settings) {
    currentSettings = { ...DEFAULT_SETTINGS, ...settings };

    els.enabled.checked = Boolean(currentSettings.enabled);
    els.fastScrollBypass.checked = Boolean(currentSettings.fastScrollBypass);
    els.skipAds.checked = Boolean(currentSettings.skipAds);
    els.altBypass.checked = Boolean(currentSettings.altBypass);

    const mode = ['native', 'smooth', 'instant'].includes(currentSettings.scrollMode)
      ? currentSettings.scrollMode
      : 'native';
    els.modeNative.classList.toggle('active', mode === 'native');
    els.modeSmooth.classList.toggle('active', mode === 'smooth');
    els.modeInstant.classList.toggle('active', mode === 'instant');
    els.durationRow.classList.toggle('is-disabled', mode !== 'smooth');

    for (const { key, unit } of SLIDERS) {
      els[key].value = String(currentSettings[key]);
      els[`${key}Val`].textContent = `${currentSettings[key]} ${unit}`;
    }
  }

  async function savePatch(patch) {
    currentSettings = { ...currentSettings, ...patch };
    renderSettings(currentSettings);
    if (api?.storage?.local) {
      await api.storage.local.set(patch);
    }
    await updateTabStatus();
  }

  async function updateTabStatus() {
    if (!api?.tabs?.query) return;

    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      const rawUrl = tab?.url || '';
      if (!rawUrl) {
        els.tabStatus.textContent = 'Unavailable';
        els.statusBadge.textContent = 'Standby';
        els.statusBadge.className = 'status-pill';
        return;
      }

      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const isReddit = host === 'reddit.com' || host.endsWith('.reddit.com');

      if (!isReddit) {
        els.tabStatus.textContent = host || 'Non-Reddit tab';
        els.statusBadge.textContent = 'Reddit Only';
        els.statusBadge.className = 'status-pill';
        return;
      }

      els.tabStatus.textContent = `${host}${parsed.pathname}`;

      if (!currentSettings.enabled) {
        els.statusBadge.textContent = 'Disabled';
        els.statusBadge.className = 'status-pill is-paused';
        return;
      }

      if (/\/(comments|submit|settings|prefs|message|chat|notifications)(\/|$)/i.test(parsed.pathname)) {
        els.statusBadge.textContent = 'Normal Scroll';
        els.statusBadge.className = 'status-pill';
        return;
      }

      els.statusBadge.textContent = 'Snap Active';
      els.statusBadge.className = 'status-pill is-active';
    } catch {
      els.tabStatus.textContent = 'Unavailable';
      els.statusBadge.textContent = 'Standby';
      els.statusBadge.className = 'status-pill';
    }
  }

  async function init() {
    if (api?.storage?.local) {
      const stored = await api.storage.local.get(DEFAULT_SETTINGS);
      renderSettings(stored);
    } else {
      renderSettings(DEFAULT_SETTINGS);
    }

    await updateTabStatus();

    els.enabled.addEventListener('change', () => {
      savePatch({ enabled: els.enabled.checked });
    });

    for (const [el, mode] of [
      [els.modeNative, 'native'],
      [els.modeSmooth, 'smooth'],
      [els.modeInstant, 'instant']
    ]) {
      el.addEventListener('click', () => {
        savePatch({ scrollMode: mode });
      });
    }

    for (const { key, unit } of SLIDERS) {
      els[key].addEventListener('input', () => {
        els[`${key}Val`].textContent = `${Number(els[key].value)} ${unit}`;
      });
      els[key].addEventListener('change', () => {
        savePatch({ [key]: Number(els[key].value) });
      });
    }

    for (const key of ['fastScrollBypass', 'skipAds', 'altBypass']) {
      els[key].addEventListener('change', () => {
        savePatch({ [key]: els[key].checked });
      });
    }

    els.btnReset.addEventListener('click', () => {
      savePatch({ ...DEFAULT_SETTINGS });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
