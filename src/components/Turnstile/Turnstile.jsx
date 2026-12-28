// Cloudflare Turnstile bot check. Each token works once and lasts 5 minutes, so forms call
// reset() after every submit. Without a site key in .env.local, nothing is shown.
import { useEffect, useImperativeHandle, useRef } from 'react';
import { useShownTheme } from '../../lib/useSettings.js';
import './Turnstile.css';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
export const TURNSTILE_ON = Boolean(SITE_KEY);
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise;
const loadScript = () => {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = undefined; // allow a retry on the next form
      reject(new Error('Turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
};

export default function Turnstile({ onToken, ref }) {
  const boxRef = useRef(null);
  const widgetRef = useRef(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const theme = useShownTheme(); // redraw only when the theme on screen actually changes

  useImperativeHandle(ref, () => ({
    reset() {
      onTokenRef.current(null);
      if (widgetRef.current != null) window.turnstile?.reset(widgetRef.current);
    },
  }), []);

  useEffect(() => {
    if (!TURNSTILE_ON) return undefined;
    let cancelled = false;
    loadScript()
      .then(turnstile => {
        if (cancelled || !boxRef.current) return;
        widgetRef.current = turnstile.render(boxRef.current, {
          sitekey: SITE_KEY,
          theme: theme === 'light' ? 'light' : 'dark',
          size: 'flexible',
          callback: token => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      onTokenRef.current(null); // a redrawn widget needs a fresh check
      cancelled = true;
      if (widgetRef.current != null) window.turnstile?.remove(widgetRef.current);
      widgetRef.current = null;
    };
  }, [theme]);

  if (!TURNSTILE_ON) return null;
  return <div ref={boxRef} className="turnstile" />;
}
