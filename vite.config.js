import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const HOST = '127.0.0.1'; // only this computer can reach the servers

// The only outside address the site may talk to: the Supabase project in .env.local.
const { VITE_SUPABASE_URL: SUPABASE_URL } = loadEnv('production', process.cwd(), 'VITE_');
if (!SUPABASE_URL?.startsWith('https://')) throw new Error('Set VITE_SUPABASE_URL in .env.local');
const TURNSTILE = 'https://challenges.cloudflare.com'; // bot check: its script and its frame, nothing else
// Connect Wallet: Glyph's sign-in service and WalletConnect's relay. Its tracking and settings
// addresses (pulse.walletconnect.org, api.web3modal.org) stay blocked on purpose.
const WALLETS = 'https://auth.privy.io wss://relay.walletconnect.org';

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', // Glyph's sign-in window must be able to answer
  'Cache-Control': 'no-store',
};

// Strict policy for the finished build: only our own files, nothing inline, no eval.
// blob: lets the 3D viewer unpack the pictures stored inside a model file. Only our own code can make one.
export const BUILD_CSP =
  `default-src 'none'; script-src 'self' ${TURNSTILE}; frame-src ${TURNSTILE}; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; ` + // data: wallet logos; blob: 3D model pictures
  `connect-src 'self' blob: ${SUPABASE_URL} ${WALLETS}; ` +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Development only: Vite injects inline scripts/styles for live reload and talks over a websocket.
const DEV_CSP =
  `default-src 'none'; script-src 'self' 'unsafe-inline' ${TURNSTILE}; frame-src ${TURNSTILE}; style-src 'self' 'unsafe-inline'; ` +
  `img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob: ws://${HOST}:* ${SUPABASE_URL} ${WALLETS}; ` +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export const PREVIEW_HEADERS = { ...BASE_HEADERS, 'Content-Security-Policy': BUILD_CSP };

export default defineConfig({
  plugins: [react()],
  publicDir: 'static', // copied as-is (public/ holds the old site's files, which don't belong here)
  build: { assetsInlineLimit: 0 }, // small images stay real files: the security policy blocks inlined data: ones
  server: { host: HOST, port: 5173, strictPort: true, headers: { ...BASE_HEADERS, 'Content-Security-Policy': DEV_CSP } },
  preview: { host: HOST, port: 8080, strictPort: true, headers: PREVIEW_HEADERS },
});
