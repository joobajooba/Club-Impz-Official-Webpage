---
title: Club Impz — live settings
date: 2026-12-28
tags:
  - club-impz
  - launch
---

# Live settings

Everything the site needs that is **not** in the code. Names only: never write a value or a key here. See [[launch-checklist]] for what is still to do.

## Website environment variables

Set these on the web host (and in `.env.local` on your own computer). They are built into the public website, so none of them may be a secret key.

| Name | Needed | Used for |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes: the build stops without it | Supabase address, also written into the security policy |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase public key |
| `VITE_TURNSTILE_SITE_KEY` | Yes | Bot check on Sign Up, Log In and Forgot Password |
| `VITE_WALLETCONNECT_PROJECT_ID` | Optional, not set yet | WalletConnect; without it, it stays out of the wallet list |

## Supabase functions

Project `pxynbwxueyjvrkirnbbl`. All three are live with "Verify JWT" off, because each does its own checking.

| Function | Does |
| --- | --- |
| `login` | Log in with username and password |
| `members` | Members list and Impz counts |
| `wallet` | Link or disconnect a wallet, and choose a profile picture |

## Supabase function secrets

| Name | Set by | Live on 2026-12-28 |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | You | **No.** Until it is set, all three functions answer only the local test addresses |
| `ROBINHOOD_RPC_URL` | You, optional | No (the free public address is used) |
| `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase, automatically | Yes; read by our code |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_JWKS`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL` | Supabase, automatically | Yes |

## Database

Apply every file in `supabase/migrations/`, in order. On 2026-12-28 the live project had all five.

> [!warning] Don't push the settings file
> `supabase/config.jsonc` holds the local starter settings, not the live ones. `supabase config push` would overwrite the dashboard settings below.

## Supabase dashboard settings

These can't be read from the code. This is what the site expects; check each one in the dashboard.

- **Authentication → URL Configuration:** Site URL, and Redirect URLs for `/profile` (after confirming an email) and `/reset-password`.
- **Authentication → Bot and Abuse Protection:** CAPTCHA on, provider Turnstile, with the Turnstile secret key.
- **Authentication → Email:** Confirm email on, minimum password length 10, Secure password change on.
- **Authentication → Passwords:** Leaked password protection on.
- **Authentication → Web3 / wallet login:** off.
- **Authentication → SMTP:** a custom email sender.
- **Authentication → Rate limits:** sign-ups and sign-ins, and emails per hour.

## Other accounts

- **Cloudflare Turnstile:** one widget for the real domain. Its site key goes on the web host, its secret key in Supabase.
- **WalletConnect (Reown):** a project ID, with the real domain on its allowed list.
- **Web host:** the headers in `PREVIEW_HEADERS` (`vite.config.js`), `Strict-Transport-Security`, and `index.html` for unknown addresses.

## Outside addresses in the security policy

From `BUILD_CSP` in `vite.config.js`. Anything not listed is blocked.

| Address | Rule | Why |
| --- | --- | --- |
| `https://challenges.cloudflare.com` | `script-src`, `frame-src` | Turnstile |
| The `VITE_SUPABASE_URL` address | `connect-src` | Accounts, database and functions |
| `https://auth.privy.io` | `connect-src` | Glyph wallet sign-in |
| `wss://relay.walletconnect.org` | `connect-src` | WalletConnect |

`img-src` also allows `data:` and `blob:`, and `connect-src` allows `blob:`. These are not outside addresses.

The `members` and `wallet` functions also read Robinhood Chain (`https://rpc.mainnet.chain.robinhood.com`, unless `ROBINHOOD_RPC_URL` is set). That happens on the server, so the policy doesn't list it.
