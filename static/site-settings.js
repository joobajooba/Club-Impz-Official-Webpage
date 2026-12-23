// Site settings: the one place they are defined, checked, saved and applied.
// Loaded as a normal (blocking) script in <head>, so saved choices apply before the page
// appears: no flash of the wrong theme, and no inline script (the security policy forbids them).
// Saved only in this browser (localStorage). The React side uses it through src/lib/useSettings.js.
(() => {
  const KEY = 'club-impz-settings';
  const root = document.documentElement;
  const deviceLight = window.matchMedia('(prefers-color-scheme: light)');
  const deviceReduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Allowed values; the first is the default unless DEFAULTS says otherwise.
  const OPTIONS = {
    theme: ['dark', 'light', 'device'],
    contrast: ['off', 'on'],
    transparency: ['normal', 'reduce'],
    textSize: ['small', 'normal', 'large', 'xlarge'],
    easyFont: ['off', 'on'],
    spacing: ['normal', 'roomy'],
    mute: ['off', 'on'],
    motion: ['normal', 'reduce'],
  };
  const defaults = () => ({
    theme: 'dark',
    contrast: 'off',
    transparency: 'normal',
    textSize: 'normal',
    easyFont: 'off',
    spacing: 'normal',
    mute: 'off',
    volume: 100, // 0 to 100. No sounds yet: saved ready for later.
    motion: deviceReduceMotion.matches ? 'reduce' : 'normal', // starts with the device setting
  });

  // Anything missing, unknown or wrong falls back to its default.
  const clean = raw => {
    const out = defaults();
    if (!raw || typeof raw !== 'object') return out;
    for (const [key, allowed] of Object.entries(OPTIONS)) {
      if (allowed.includes(raw[key])) out[key] = raw[key];
    }
    if (Number.isInteger(raw.volume) && raw.volume >= 0 && raw.volume <= 100) out.volume = raw.volume;
    return out;
  };

  // Only what the visitor actually chose is saved, so unchosen settings keep following the device.
  const saved = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {}; // bad JSON, or storage blocked (some private modes)
    }
  };
  const read = () => clean(saved());

  // Only fixed, checked values reach the page, as attributes on <html> that the CSS reads.
  const apply = s => {
    const theme = s.theme === 'device' ? (deviceLight.matches ? 'light' : 'dark') : s.theme;
    Object.assign(root.dataset, {
      theme,
      contrast: s.contrast,
      transparency: s.transparency,
      textSize: s.textSize,
      easyFont: s.easyFont,
      spacing: s.spacing,
      motion: s.motion,
    });
  };

  let current = read();
  const listeners = new Set();
  const update = next => {
    current = next;
    apply(current);
    listeners.forEach(fn => fn());
  };

  window.ClubSettings = Object.freeze({
    OPTIONS,
    get: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    shownTheme: () => root.dataset.theme, // 'dark' or 'light' after "Match device" is worked out
    set(key, value) {
      const chosen = { ...saved(), [key]: value };
      const next = clean(chosen);
      const valid = Object.fromEntries(Object.entries(chosen).filter(([k, v]) => k in next && next[k] === v));
      try { localStorage.setItem(KEY, JSON.stringify(valid)); } catch { /* still applies for this visit */ }
      update(next);
    },
    reset() {
      try { localStorage.removeItem(KEY); } catch { /* nothing saved to remove */ }
      update(defaults());
    },
  });

  apply(current);
  // Live device changes: "Match device" follows the theme, and an unchosen Reduce motion follows the device.
  deviceLight.addEventListener('change', () => update(current));
  deviceReduceMotion.addEventListener('change', () => update(read()));
  window.addEventListener('storage', event => { if (event.key === KEY) update(read()); }); // other tabs
})();
