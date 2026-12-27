---
title: Club Impz website — project note
date: 2026-12-22
tags:
  - club-impz
  - website
status: v4-accounts-stage-1
---

# Club Impz website

A React site with a fixed navbar. The **Menu** icon opens four cards of links over the page. Every page is blank for now.

## Navbar

| Part | Where | Notes |
| --- | --- | --- |
| Bar | Fixed to the top, full width | 5.5% of the screen width tall, at least 56px. Square edges. |
| Gradient line | Bottom edge of the bar, and of the open menu | 3px, brand gradient |
| Menu button | Left, 2% from the edge | Icon only. ☰ turns into ✕ while open. |
| Logo | Exact centre | 80% of the bar's height, shrinking only when a side needs the room. Clicking it goes home without a reload. |
| Profile picture | Right, 2% from the edge | Grey square with 4px rounded corners, the same size as the icons |

## Menu cards

| Card | Links |
| --- | --- |
| Information | Meet the Team, Official Links, FAQs, News |
| Club Tools | 3D Models, Imp Customisation, Implingz Collection, Imp Coin Market |
| The Community | Members, Hall of Fame, Club Calendar, Previous Events |
| Contact Us | Mail Us, Official Discord Server |

- The card holding the current page gets the brand gradient, with white semi-bold text. The page's link is underlined and marked `aria-current="page"`.
- Four cards in a row on laptops, 2 × 2 on tablets, stacked on phones.
- The menu closes with the button, Escape, a click outside, or choosing a link.

## Player accounts (Stage 1)

Built with Supabase (project `pxynbwxueyjvrkirnbbl`). Details are in `.env.local`, which Git ignores.

- **Profile menu:** the profile picture opens a glass menu. Signed out, it shows Log In and Sign Up. Signed in, it shows the username, My Profile and Log Out.
- **Sign up:** username (unique, capitals ignored), email, password (10 or more characters), age group, and a terms tick. Country and news are optional. Email must be confirmed.
- **Under 13s:** blocked in the browser (the form is wiped and nothing is sent) **and** in the database (the sign-up is cancelled and nothing is saved).
- **Log in:** username and password, through the `login` server function. It looks up the email privately, gives one message for every failure, and limits guesses.
- **My Profile:** players can change only their country and news choice. Age group, username and terms record are locked by the database.
- **Terms and Privacy:** draft placeholders, version `2026-12-22-draft`.
- **Bot check:** Cloudflare Turnstile on Sign Up, Log In and Forgot Password. Supabase checks it on the server (CAPTCHA on), so it can't be skipped. It only works on `localhost` and `impz.club`, so open the site at **http://localhost:8080**.

| Piece | Where |
| --- | --- |
| Shared Supabase client | `src/lib/supabase.js` |
| Who is signed in | `src/lib/AuthContext.jsx` |
| Database tables, rules and gatekeeper | `supabase/migrations/20261223021128_player_accounts.sql` |
| Login server function | `supabase/functions/login/index.js` |
| Live server checks | `tests/accounts-check.mjs` |
| Live database rule checks | `tests/database-check.sql` |

> [!important] Database rules hold without the website
> Row Level Security is on for every table. The sign-up gatekeeper runs inside the database, so the age, terms and username rules also apply to anyone who calls Supabase directly. This was tested against the live project.

See [[launch-checklist]] for what is still needed before going live (CAPTCHA, email sender, rate limits, real terms).

## 3D Models page

`/tools/3d-models` shows an Imp in 3D, with filters on the left.

- **Models:** two so far, the Green Imp and a pink Imp with a flaming cap. They come from the old site's Otherside Models page, made about six times smaller for the web without changing their shape.
- **Traits:** all 82 traits, with how many of the 2,222 Impz have each one. Only the Green body can be ticked for now. To open more, edit `OPEN_TRAITS` in `src/lib/impTraits.js`.
- **Number search (testing only):** 1 shows the Green Imp and 2 the pink one. These are not real Imp numbers. Switch it off before launch with `NUMBER_SEARCH_ON` in `src/lib/impTraits.js`.
- **Add a model:** put the `.glb` file in `src/assets/models/` and add it to the list in `src/lib/impModels.js`.
- **Viewer:** `src/components/ModelViewer/`, built with Three.js. It only downloads when someone opens this page.
- **Security rule change:** the Content-Security-Policy now also allows the site to load its own files and `blob:` pictures, because the textures are packed inside the model files. Nothing from other websites was added.

## Colours

| Name | Value | Used for |
| --- | --- | --- |
| Background | `#1E1E1E` | Page and navbar |
| Placeholder | `#3A3A3A` | Profile picture |
| Card | `#2A2A2A` | Menu cards |
| Brand red | `#F12F38` | Left end of the brand gradient (from the logo) |
| Brand blue | `#2356F6` | Right end of the brand gradient (from the logo) |

> [!tip] Changing colours or sizes
> Every colour and size is a variable in `src/styles/variables.css`. Component files hold no colour codes.

## Folders

- `src/components/`: one folder per part (`CardNav`)
- `src/pages/`: the home, blank and "page not found" pages
- `src/styles/`: shared theme variables and base styles
- `src/assets/`: images (the navbar logo)
- `src/siteMap.js`: the one list of menu cards and pages
- `tests/browser-check.mjs`: browser checks, run with `npm test`
- `docs/`: notes like this one

## Running it

- `npm start`: builds and serves the site at http://127.0.0.1:8080 with the strict security headers. Stop with Ctrl+C.
- `npm run dev`: development mode at http://127.0.0.1:5173, which reloads as you edit.
- `npm test`: builds, then runs the browser checks in headless Chrome.

## Decisions

- **React stack:** Vite, React and React Router, with plain JavaScript and CSS. No TypeScript or Tailwind.
- **Card menu:** adapted from React Bits CardNav. Unused options were removed: themes, glass, hover-open, intro animation, the CTA button.
- **Bar height in pixels:** the bar's height is measured in real pixels, because a `vw` value read as a number would be wrong. It is re-measured whenever the window resizes.
- **Logo centring:** the logo stays exactly centred. Its size limit comes from the wider side of the bar, measured live, so it never overlaps on phones.
- **Home and Wallet buttons:** removed. The logo is the home link.
- **Wallet:** removed for now. A wallet connection (MetaMask, Rabby, Glyph) can come back later as its own component.
- **Logo file:** trimmed and resized to 1112 × 320 (sharp on Retina). Photo metadata was removed.
- **Packages:** React, React Router, Vite, Supabase, the two Hugeicons packages, and Three.js for the 3D models.
- **Local only:** both local servers answer only on 127.0.0.1.

> [!warning] Readability on the current card
> White text on the red end of the gradient has a contrast of about 4.0 : 1. That is just under the 4.5 : 1 guideline for small text. The blue end is fine (about 5.6 : 1). The colours were not changed without asking.

> [!info] Development mode is less strict
> `npm run dev` allows inline scripts and styles, plus a live-reload connection, because Vite needs them. The built site (`npm start`) does not.

## Set up again on the real host at launch

> [!warning] The local server does not go live
> The local preview is only for your own computer. These protections must be set up again on the real web host:

- [ ] HTTPS, plus the `Strict-Transport-Security` header
- [ ] `Content-Security-Policy`: copy the exact value from `BUILD_CSP` in `vite.config.js`
- [ ] `X-Content-Type-Options: nosniff`
- [ ] `X-Frame-Options: DENY`
- [ ] `Referrer-Policy: no-referrer`
- [ ] `Permissions-Policy`
- [ ] `Cross-Origin-Opener-Policy: same-origin`
- [ ] Every unknown address must serve `index.html` (a "rewrite"), so direct links and refreshes work
- [ ] Serve only the built `dist/` folder, with folder listings turned off
- [ ] Caching rules: files in `dist/assets/` can be cached for a long time, while `index.html` should not be
