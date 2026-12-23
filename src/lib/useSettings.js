// React access to the site settings. They are defined, checked and applied in
// static/site-settings.js, which index.html loads before this app.
import { useSyncExternalStore } from 'react';

// If that file failed to load, the site still works with the default look; settings just don't change.
const FALLBACK = Object.freeze({ theme: 'dark', contrast: 'off', transparency: 'normal', textSize: 'normal',
  easyFont: 'off', spacing: 'normal', mute: 'off', volume: 100, motion: 'normal' });
const store = window.ClubSettings ?? (console.error('site-settings.js did not load: settings are off'), {
  OPTIONS: {}, get: () => FALLBACK, shownTheme: () => 'dark', subscribe: () => () => {}, set() {}, reset() {},
});

export const SETTING_OPTIONS = store.OPTIONS;
export const setSetting = store.set;
export const resetSettings = store.reset;
export const useSettings = () => useSyncExternalStore(store.subscribe, store.get);
export const useShownTheme = () => useSyncExternalStore(store.subscribe, store.shownTheme);
