---
title: Club Impz website — project note
date: 2026-12-22
tags:
  - club-impz
  - website
status: v4-accounts-stage-1
---

# Club Impz website

A React site with a fixed navbar. The **Menu** button opens four cards of links over the page, and **Settings** opens four cards of display settings in the same panel. Menu pages that aren't built yet show their name and "Coming soon!".

## Navbar

| Part | Where | Notes |
| --- | --- | --- |
| Bar | Fixed to the top, full width | 5.5% of the screen width tall, at least 56px. Square edges. |
| Gradient line | Bottom edge of the bar, and of the open menu | 3px, brand gradient |
| Logo | Left, 2% from the edge (same gap as the profile picture) | 80% of the bar's height, shrinking when the buttons need the room. Clicking it goes home without a reload. |
| Buttons | Right side: Settings, Home, Menu, Profile picture | 46px filled squares with 5px corners and 22px symbols (sized like monstersinmyuniverse.com), 16px apart. The profile picture is 2% from the edge. |
| Selected | Open panel, or Home on the home page | The symbol turns to the brand gradient (high contrast mode fills the button instead). Menu's ☰ also turns into ✕. |
| Phones | | Gaps shrink first (8px, then 4px), then buttons (40px below 340px wide). |

## Settings

Saved only in the visitor's browser (no account needed). Defined, checked and applied in `static/site-settings.js`, which loads before the app so the saved theme shows with no flash. The site reads them as attributes on `<html>` and CSS variables in `src/styles/variables.css`.

| Card | Settings |
| --- | --- |
| Colours | Theme (Dark, Light, Match device), High contrast, Reduce see-through effects |
| Fonts | Text size (Small, Normal, Large, Extra large), Easy-to-read font (Verdana or similar, already on devices), Text spacing (Normal, Roomy) |
| Sounds | Mute all, Master volume. Saved for later: the site has no sounds yet. |
| Other | Reduce motion (starts with the device setting), Reset to default |

- Only one of Menu, Settings and the profile menu is open at a time. Menu and Settings swap their cards smoothly.
- Chosen options are highlighted light grey in dark mode and dark grey in light mode (no tick). Faint lines separate the settings in each card.
- Font sizes are in `rem`, so Text size reaches the whole site.

## Menu cards

| Card | Links |
| --- | --- |
| Information | Meet the Team, Official Links, FAQs, News |
| Club Tools | 3D Models, Imp Customisation, Implingz Collection, Imp Coin Market |
| The Community | Members, Hall of Fame, Club Calendar, Previous Events |
| Stores | Official Store, Imp Coin Vendor |
| Contact Us | Mail Us, Official Discord Server (opens the Discord invite in a new tab) |
| Lore | Planet XYZ, Imp Races/Biomes, Imp Characters |

- The card holding the current page gets the brand gradient, with white semi-bold text. The page's link is underlined and marked `aria-current="page"`.
- Two rows of three on laptops, two columns on tablets, stacked on phones.
- A link with `href` instead of `path` in `src/siteMap.js` goes to another website in a new tab.
- The menu closes with the button, Escape, a click outside, or choosing a link.

## Home page

| Section | What it shows |
| --- | --- |
| Hero | The Implingz banner picture with the title in front, and three buttons: Start Playing, Join the Community, View Collection |
| What is Club Impz? | Three pixel imps thinking about games, prizes and friends |
| The Imp Collection | Nine pixel imps and a **Mix the traits** button |

- **Button addresses:** all in `src/siteLinks.js`.
- **Banner picture:** `src/assets/homepage_banner.webp`. To change it, replace that file, or point `--hero-image` in `variables.css` at a new one.
- **Pixel imps:** stand-ins drawn in `src/components/PixelImp/sprites.js`, not real Implingz.
- **Heading font:** Gasoek One, free to use (Open Font License), served from our own site.
- **Settings:** the home page follows light theme, high contrast (edges on buttons and sections), text size, easy-to-read font (which also replaces Gasoek One) and reduce motion. On phones with big text or roomy spacing, the hero buttons stack one per row.

## Club Calendar

The page at `/community/club-calendar` (menu: The Community). A month calendar with a "Coming up" list beside it (under it below 1000px). Clicking an event opens its details and an "Add to Google Calendar" button.

**To add an event**, open `src/events.js`, copy the existing line, paste it underneath (with a comma between) and change it:

```js
{ name: 'Imp Coin Hunt', start: '2027-02-02T20:00:00Z', host: 'J00BA', place: 'Club Impz' },
```

- `start` is the date and time in GMT, written as year-month-day, `T`, hours:minutes:seconds, then `Z`. Keep the `Z`.
- Order doesn't matter; the page sorts events by time. No database is involved.
- Events sit on their GMT day for everyone. Only the pop-up's "Your local time" changes for each visitor.
- "Coming up" drops an event 3 hours after it starts. Google Calendar links use a 1 hour length; the page shows no end time.
- To link to a month, add `?month=2027-01` to the address.
- Colours and sizes are in the "Club Calendar" block of `variables.css`; the date rules are in `src/lib/calendar.js`.

## FAQs

The page at `/info/faqs` (menu: Information). Questions sit in groups; each opens its answer under it, and several can be open at once.

**To change the questions**, edit `src/faqs.js`. An answer is a list of pieces: plain text, `{ text, href }` for another website (opens in a new tab) or `{ text, to }` for a page on this site. `list` adds bullet points. Copy a block to add a question or a group.

## Official Links

The page at `/info/official-links` (menu: Information). Square logo buttons for Discord and OpenSea; selecting one opens a "Leaving Club Impz" pop-up showing the full address, with Cancel and Continue (opens a new tab).

- **Addresses:** `src/siteLinks.js` (the same Discord invite is used by the home page and FAQs).
- **Logos:** official files from each brand page, saved in `src/assets/logos` (Discord: discord.com/branding; OpenSea: docs.opensea.io/docs/logos).
- **To add a link:** add its address to `siteLinks.js`, its logo to `src/assets/logos`, and a line to the list at the top of `src/pages/OfficialLinks.jsx`.
- **Pop-ups:** the calendar and this page share one pop-up, `src/components/Dialog`.

## Meet the Team

One wide card per person at `/info/meet-the-team`: picture, name and role on the left; "Meet NAME" and a short introduction on the right, with a glow in that person's colour.

**To add or change someone,** edit `src/team.js`:
1. Put a 640 x 640 PNG of their imp in `src/assets/team/` and import it at the top.
2. Add or change their line: `name`, `role`, `picture`, `intro`, `accent` and, if they have one, `x` (their X username without the @). With no `x`, no X button shows.
3. `accent` names a `--team-accent-*` colour in `src/styles/variables.css`. For a new colour, add one there.

> [!note]
> The imps are 64 blocks wide, so pictures are shown at 256px (computers) and 128px (phones) to keep the pixel art even. Names show exactly as typed.

## Profile pictures

Players with a linked wallet can use one of their own Impz as their profile picture. It shows on My Profile, in the navbar's profile button and on the Members page. Wallets are 18 and over, so 13 to 17s show their first letter instead. (The Impling's number can lead to the full wallet address on the blockchain).

- **Only Impz, only theirs:** the `wallet` server function asks the Implingz contract who owns each Impling (the same blockchain read as the Members page). `imps` lists what the linked wallet holds; `picture` checks `ownerOf` for that one Impling before saving. No other contract is ever asked, so no other collection can be used.
- **Stored:** `profiles.avatar_imp` (1 to 2,222). Only the server can set it: column permissions and a trigger refuse the website, and it can only be set while a wallet is linked (`set_avatar` also checks it is still the same wallet).
- **Taken down:** when the player disconnects their wallet, when they open the picker, and whenever the Members page refreshes its blockchain copy (at most every 5 minutes, `clear_sold_pictures`) if the Impling has left their wallet.
- **Pictures:** all 2,222 are saved on this site in `static/imps/<number>.png` at 64 x 64 (one pixel per block of the 640 x 640 art, so nothing changes), shown with sharp pixels. `npm run imp-pictures` downloads them again from IPFS if the art ever changes.
- **Files:** `src/pages/Profile.jsx` (picker), `supabase/functions/wallet/pictures.js`, `supabase/migrations/20261227120000_profile_picture.sql`, `20261227130000_members_pictures.sql` (Members page).

## Player accounts (Stage 1)

Built with Supabase (project `pxynbwxueyjvrkirnbbl`). Details are in `.env.local`, which Git ignores.

- **Profile menu:** the profile picture opens a glass menu. Signed out, it shows Log In and Sign Up. Signed in, it shows the username, My Profile and Log Out.
- **Sign up:** username (unique, capitals ignored), email, password (10 or more characters), age group, and a terms tick. Country and news are optional. Email must be confirmed.
- **Under 13s:** blocked in the browser (the form is wiped and nothing is sent) **and** in the database (the sign-up is cancelled and nothing is saved).
- **Log in:** username and password, through the `login` server function. It looks up the email privately, gives one message for every failure, and limits guesses.
- **My Profile:** players can change only their country and news choice. Age group, username and terms record are locked by the database.
- **Terms and Privacy:** version `2026-12-28`, with the wording in `src/legal/`. A new version needs `src/lib/terms.js` and a migration for `current_terms_version()`, live at the same time.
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

## Members page

`/community/members` lists every member with a confirmed email, biggest Impz collections first.

- **Shown:** username, a shortened wallet address (like `0x71c7…8976f`), region (their optional country), account age, and Impz in total and per tier. Address and region are only shown for 18 and over. Email, age group and the full wallet address never leave the server: the address is shortened inside the database.
- **Impz counts:** the `members` server function asks the blockchain who owns all 2,222 Implingz and adds them up per linked wallet. It keeps a copy in the database and refreshes it at most every 5 minutes, when someone opens the page.
- **Tiers:** from each Impling's "Tier" trait, saved in `supabase/functions/members/tiers.js`. If traits ever change, run `npm run impz-tiers` and redeploy `members`.
- **Wallets:** counts come from the wallet on each player's profile (see [[#Wallet linking]]). Until a player links one, their counts show "–".
- **Profile pictures:** each member's chosen Impling (see [[#Profile pictures]]), 18 and over only; otherwise the first letter of the username.
- **Settings:** light and high contrast have their own row and tier colours (all 4.5:1 or more). Text sizes are in rem, and the table turns into cards by its own width, so Extra large text never scrolls sideways.

## Wallet linking

Logged-in players link **one** wallet to their account by signing a free message. See [[launch-checklist#Wallet linking]] for what is needed before launch.

- **Where:** the account menu shows **Connect Wallet**, or the shortened address once linked. My Profile shows the address, the date it was verified and **Disconnect wallet** (with "Are you sure?").
- **Pop-up:** RainbowKit 2.2.11 with wagmi 2, viem 2 and React Query 5, in its wide layout: wallets on the left, "What is a Wallet?" on the right; phones get RainbowKit's sheet from the bottom. One group, "Popular": MetaMask, Rabby, Glyph, WalletConnect. Other wallets a player has installed may appear too; they go through the same check.
- **Loads only when opened:** all wallet code sits in `src/wallet/` and downloads only when Connect Wallet is clicked. The first page load is the same size as before.
- **The proof:** the server writes a "Sign-In with Ethereum" message: *Link this wallet to the Club Impz account USERNAME. This is free: no transaction and no gas fee.* The wallet signs it with `personal_sign`. Nothing else is ever asked of a wallet; `tests/wallet-rules-check.mjs` fails if a transaction, approval or typed-data request is added.
- **18 and over only** (J00BA, 2026-12-28): under-18s aren't offered Connect Wallet, and the `wallet` function, `link_wallet` and a rule on the `profiles` table all refuse it.
- **Before signing:** the player is told the shortened address will be shown on the Members page.
- **Afterwards:** the browser's wallet connection is ended and anything RainbowKit, WalletConnect or Glyph saved is cleared. Switching wallet part way through stops and asks to start again.
- **Glyph:** `toPrivyWallet` with Glyph's public app ID `cly38x0w10ac945q9yg9sm71i` (checked against `@use-glyph/sdk-react` 2.3.8). Its sign-in window comes back to this site; `src/main.jsx` hands the answer over before the page draws.
- **WalletConnect:** needs a free project ID in `.env.local` as `VITE_WALLETCONNECT_PROJECT_ID`. Without one it stays out of the list.
- **Look:** RainbowKit's own dark theme, like rainbowkit.com. It runs with `theme={null}` (its inline theme style would break the security policy), so every `darkTheme()` value is copied into `src/wallet/wallet.css`. It stays dark in the light theme and keeps RainbowKit's rounded font and sizes; reduced motion still applies. The site's own steps after connecting (confirm, sign, done) still use the site's style.

| Piece | Where |
| --- | --- |
| Pop-up and signing | `src/wallet/WalletLink.jsx`, `src/wallet/wallet.css` |
| Server function (start, finish, disconnect) | `supabase/functions/wallet/index.js`, `rules.js` |
| Database | `supabase/migrations/20261226120000_wallet_link.sql` |
| Checks | `tests/wallet-rules-check.mjs`, `tests/wallet-browser-check.mjs` (both in `npm test`), `tests/wallet-attack-check.mjs` (live), `tests/database-check.sql` |

> [!important] All checks happen on the server
> The `wallet` function checks the login with Supabase itself, takes the player only from that login, writes the whole message, and uses each request up in one database step **before** checking the signature. Normal wallets are checked first, then smart wallets on Robinhood Chain only. The database allows one wallet per account and one account per wallet. Players can read their own address but never write it: the column permissions and a trigger both refuse. Requests, attempts and the security log are in tables the website cannot read.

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

- `src/components/`: one folder per part (`CardNav`, `SettingsCards`, `ProfileMenu`, `Turnstile`)
- `static/`: files copied into the build as they are (`site-settings.js`)
- `src/pages/`: the home, menu, "Coming soon!" and "page not found" pages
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
- **Logo position:** on the left at every width, so it never has to squeeze between buttons.
- **Home button:** back on the right, next to Settings. The logo also goes home.
- **Settings script:** a normal script file (not inline), so the strict security policy stays unchanged.
- **Wallet:** RainbowKit, not a custom pop-up. wagmi 2 because RainbowKit 2 does not support wagmi 3.
- **Wallet storage off:** wagmi keeps nothing between visits (`storage: null`, no reconnect on load).
- **No blockchain reads in the browser:** wagmi's chain connections refuse every request, so name lookups and balances never reach outside addresses. The server does all checking.
- **Smooth corners:** the stepped pixel corners are gone. One variable, `--corner-radius`, rounds buttons, pictures and the members table. The imps themselves stay pixel art.
- **Logo file:** trimmed and resized to 1112 × 320 (sharp on Retina). Photo metadata was removed.
- **Packages:** React, React Router, Vite, Supabase, the two Hugeicons packages, Three.js for the 3D models, and for wallets only: RainbowKit, wagmi, viem, React Query and Privy's cross-app connector (exact versions). `overrides` in `package.json` lift six deep dependencies to fixed versions so `npm audit` shows 0 problems.
- **Local only:** both local servers answer only on 127.0.0.1.

> [!warning] Readability on the current card
> White text on the red end of the gradient has a contrast of about 4.0 : 1. That is just under the 4.5 : 1 guideline for small text. The blue end is fine (about 5.6 : 1). The colours were not changed without asking. The same applies to selected settings choices. High contrast mode uses darker gradient ends (about 5.9 : 1).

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
- [ ] `Cross-Origin-Opener-Policy: same-origin-allow-popups` (Glyph's sign-in window must be able to answer)
- [ ] Every unknown address must serve `index.html` (a "rewrite"), so direct links and refreshes work
- [ ] Serve only the built `dist/` folder, with folder listings turned off
- [ ] Caching rules: files in `dist/assets/` can be cached for a long time, while `index.html` should not be
