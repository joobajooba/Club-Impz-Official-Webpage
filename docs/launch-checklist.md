---
title: Club Impz — launch checklist
date: 2026-12-23
tags:
  - club-impz
  - launch
---

# Launch checklist

Things to do before the site goes live. Tick them off as you go.

## 3D Models page

- [ ] Switch off the test number search: set `NUMBER_SEARCH_ON` to `false` in `src/lib/impTraits.js`.
- [ ] Copy the Content-Security-Policy to the real host again from `vite.config.js`. It changed for the 3D models.

## Bot protection

- [ ] Turnstile is set up for testing with `127.0.0.1` allowed. At launch, make a **separate widget for the real domain only** (no local addresses), and swap in its site key and secret key.

### Original setup steps

- [ ] Create a free Cloudflare account and a **Turnstile** widget for the real domain.
- [ ] Paste the Turnstile **secret key** into Supabase: Authentication → Bot and Abuse Protection → Enable CAPTCHA protection.
- [ ] Add the Turnstile **site key** to the website, and add the widget to Sign Up, Log In and Forgot Password.
- [ ] Pass the Turnstile token through the login server function to Supabase.
- [ ] Allow `https://challenges.cloudflare.com` in the security policy (`script-src` and `frame-src`).

## Supabase settings

- [ ] Authentication → URL Configuration: set **Site URL** to the real domain, and add it to **Redirect URLs**.
- [ ] Set the login function's allowed sites: `npx supabase secrets set ALLOWED_ORIGINS=https://your-domain`.
- [ ] Add a custom email sender (SMTP). The built-in one sends only a few emails per hour.
- [ ] Check that **Confirm email** is on, **Minimum password length** is 10, and **Web3 / wallet login is off**.
- [ ] Raise the **sign-ups and sign-ins** rate limit (now 150 per 5 minutes). Logins go through the server function, so Supabase counts them as one sender: that's about 30 logins a minute for the **whole site**.
- [x] Tested 2026-12-23: visitors can't fake `X-Forwarded-For` (Supabase replaces it with the real address), which is what the login function uses. Faking `CF-Connecting-IP` is blocked by Cloudflare. `True-Client-IP` *can* be faked, so never use it. Retest if Supabase changes its network setup.
- [x] **Secure password change** is on (turned on 2026-12-23).
- [ ] Test it with a login more than 24 hours old: changing the password should ask for a fresh login. (Couldn't be tested on day one.)
- [ ] With CAPTCHA on, consider showing it after a few failed logins instead of pausing the username: that stops guessers without letting griefers lock players out.
- [ ] Email limit is **2 per hour** with the built-in sender, and it only delivers to Supabase team members. Real players need the custom SMTP above.

## Move impz.club to the new site

impz.club currently runs the old website and an old Supabase database.

- [ ] Decide whether anything in the old database (players, data) must be kept or moved. Back it up first.
- [ ] Host the new site (with every security header from `vite.config.js`).
- [ ] **Before moving it:** every Impling's details live on the old site (`https://www.impz.club/api/metadata/1` to `/2222`, and `/avatars/`). The collection's contract points there, so the new host must answer the same addresses, or OpenSea and wallets lose the names, pictures and traits.
- [ ] Point impz.club at the new host. The old site stops being reachable there.
- [ ] Update Supabase Site URL and Redirect URLs to `https://impz.club`, and set the login function's `ALLOWED_ORIGINS` to `https://impz.club`.
- [ ] Remove `localhost` from the live Turnstile widget (or use a separate production widget).

## Members page

- [ ] Say in the Privacy Policy that username, join date, Impz counts and, for 18 and over, region and a shortened wallet address are shown publicly. (The draft already says this.)
- [ ] Consider a private Robinhood Chain address (for example from Alchemy) if the free public one is too slow: `npx supabase secrets set ROBINHOOD_RPC_URL=...`.

## Wallet linking

- [ ] Get a free WalletConnect project ID at https://dashboard.reown.com, put it in `.env.local` as `VITE_WALLETCONNECT_PROJECT_ID`, and add `https://impz.club` (and `http://localhost:8080` for testing) to its allowed domains.
- [ ] Set `ALLOWED_ORIGINS` for the `wallet` function to `https://impz.club` (same setting as the login function).
- [ ] Try each wallet (MetaMask, Rabby, Glyph, WalletConnect) once on the real site with an empty wallet.
- [ ] Turn on **Leaked password protection** in Supabase (Authentication, then Passwords). The security advisor asks for it.

## Legal

- [x] Replace the draft **Terms** and **Privacy Policy** with the real text, ideally checked by a lawyer.
- [ ] When they change, bump the version in **both** `src/lib/terms.js` and the database's `current_terms_version()` (a new migration).
- [ ] Keep a copy of every old version (for example `/terms/2026-12-22-draft`), and make My Profile link each player to the version **they** agreed to. Right now it links the current pages, which is right only while there is one version.

## Web host

- [ ] Copy every security header from `vite.config.js` (`PREVIEW_HEADERS`), including the Content-Security-Policy with the Supabase address.
- [ ] HTTPS, plus `Strict-Transport-Security`.
- [ ] Make every unknown address serve `index.html`, so direct links work.
- [ ] Serve only the built `dist/` folder.

See also [[project-note]].
