// Browser check for the built site, run with the strict production headers.
// Run: npm test   (builds, starts a local preview, drives headless Chrome, no extra packages)
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { PREVIEW_HEADERS } from '../vite.config.js';
import { readdirSync, readFileSync } from 'node:fs';
import { PAGES } from '../src/siteMap.js';
import { LINKS } from '../src/siteLinks.js';
import { EVENTS } from '../src/events.js';
import { TERMS_VERSION } from '../src/lib/terms.js';
import * as cal from '../src/lib/calendar.js';
import { FAQS } from '../src/faqs.js';
import { NUMBER_SEARCH_ON, TRAITS } from '../src/lib/impTraits.js';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 8091;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`); }
};

// --- servers -------------------------------------------------------------
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0',
  `--user-data-dir=${process.env.TMPDIR || '/tmp'}/club-impz-check`, '--no-first-run', '--enable-unsafe-swiftshader', 'about:blank'],
{ stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/\S+/); if (m) resolve(m[0]); });
  setTimeout(() => reject(new Error('Chrome did not start')), 15000);
});
let up = false; // the site may also be running on 8080: --bypass-lock lets this second preview start
for (let i = 0; i < 50 && !up; i++) { try { await fetch(BASE); up = true; } catch { await sleep(200); } }
if (!up) { chrome.kill(); preview.kill(); console.log(`Test preview did not start on ${BASE}`); process.exit(1); }

// --- tiny CDP client -------------------------------------------------------
const ws = new WebSocket(wsUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const listeners = [];
ws.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); }
  else listeners.forEach(fn => fn(msg));
});
let session;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const callId = ++id; // a step that never answers fails after 15s instead of hanging the run
  const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} timed out`)); }, 15000);
  pending.set(callId, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
  ws.send(JSON.stringify({ id: callId, method, params, sessionId: session }));
});
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
({ sessionId: session } = await send('Target.attachToTarget', { targetId, flatten: true }));
await send('Page.enable');
await send('Runtime.enable');
// Record any Content-Security-Policy violation (this hook is injected by Chrome, not the page).
await send('Page.addScriptToEvaluateOnNewDocument', { source:
  "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" +
  // Count requests to Supabase, to prove some steps send nothing.
  "window.__sent=[];const f=window.fetch;window.fetch=(...a)=>{window.__sent.push(String(a[0]?.url??a[0]));return f(...a)};" });
const errors = [];
listeners.push(m => { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });

const js = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const size = (width, height = 900, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const go = async path => {
  await send('Page.navigate', { url: BASE + path });
  for (let i = 0; i < 50 && !(await js("document.readyState==='complete' && !!document.querySelector('.card-nav')").catch(() => false)); i++) await sleep(100);
  await sleep(150);
};
const settle = () => sleep(1200); // spring animation finishes well within this
const isOpen = () => js("document.querySelector('.card-nav__menu').getAttribute('aria-expanded')==='true'");
const clickAt = async (x, y) => {
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const clickEl = async sel => {
  const [x, y] = await js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  await clickAt(x, y);
};
const key = async (k, code, keyCode) => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: keyCode, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
};
// Logo: at the left edge (same 2% gap as the profile picture), not touching the gradient line or the buttons.
const logoBox = () => js(`(()=>{const r=e=>document.querySelector(e).getBoundingClientRect();
  const img=r('.card-nav__logo img'),bar=r('.card-nav__bar'),first=r('.card-nav__actions > :first-child');
  return {img:{l:img.left,r:img.right,t:img.top,b:img.bottom,w:img.width,h:img.height},bar:{l:bar.left,r:bar.right,t:bar.top,b:bar.bottom,h:bar.height},
  buttonsL:first.left,
  nat:document.querySelector('.card-nav__logo img').naturalWidth,alt:document.querySelector('.card-nav__logo img').alt}})()`);
const checkLogo = (L, label) => {
  const centreY = (L.bar.t + L.bar.b) / 2;
  assert.ok(L.nat > 0, `${label}: logo image did not load`);
  assert.equal(L.alt, 'Club Impz');
  assert.ok(Math.abs(L.img.l - (L.bar.r - L.bar.l) * 0.02) < 1, `${label}: logo not 2% from the left edge (${L.img.l})`);
  assert.ok(Math.abs((L.img.t + L.img.b) / 2 - centreY) < 1, `${label}: uneven space above/below`);
  assert.ok(L.img.b < L.bar.b - 1, `${label}: touches the gradient line`);
  assert.ok(L.img.l >= 0, `${label}: off the left edge`);
  assert.ok(L.img.r < L.buttonsL - 4, `${label}: touches the buttons (${L.img.r} vs ${L.buttonsL})`);
  assert.ok(Math.abs(L.img.w / L.img.h - 1112 / 320) < 0.02, `${label}: stretched`);
};
const metrics = () => js(`(()=>{const p=document.querySelector('.card-nav__panel'),cs=getComputedStyle(p);
  return {panel:p.getBoundingClientRect().height, bottomLine:cs.borderBottomWidth, image:cs.borderImageSource,
  navbarFull:parseFloat(getComputedStyle(document.querySelector('.card-nav')).height), mainTop:document.querySelector('main').getBoundingClientRect().top,
  mainPad:parseFloat(getComputedStyle(document.querySelector('main')).paddingTop)}})()`);

try {
  console.log('Headers and direct addresses');
  const routes = [['/', 'Club Impz'], ...PAGES.map(p => [p.path, `${p.label} | Club Impz`])];
  await check('every page address answers 200 with all security headers', async () => {
    for (const [path] of [...routes, ['/no-such-page']]) {
      const res = await fetch(BASE + path);
      assert.equal(res.status, 200, path);
      for (const [name, value] of Object.entries(PREVIEW_HEADERS)) assert.equal(res.headers.get(name), value, `${path} ${name}`);
    }
    assert.doesNotMatch(PREVIEW_HEADERS['Content-Security-Policy'], /unsafe-inline|unsafe-eval/);
  });
  await check("headers allow only our own files, Supabase, Glyph sign-in, the WalletConnect relay, data: images (wallets) and blob: (3D models); Glyph windows can answer", async () => {
    const csp = Object.fromEntries(PREVIEW_HEADERS['Content-Security-Policy'].split(';').map(d => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    const supabase = csp['connect-src'][2];
    assert.match(supabase, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
    assert.deepEqual(csp['connect-src'], ["'self'", 'blob:', supabase, 'https://auth.privy.io', 'wss://relay.walletconnect.org']);
    assert.deepEqual(csp['img-src'], ["'self'", 'data:', 'blob:']);
    assert.deepEqual(csp['style-src'], ["'self'"]);
    assert.deepEqual(csp['script-src'], ["'self'", 'https://challenges.cloudflare.com']);
    assert.doesNotMatch(PREVIEW_HEADERS['Content-Security-Policy'], /\*|pulse\.walletconnect|web3modal|unsafe/);
    assert.equal(PREVIEW_HEADERS['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups');
  });
  await check('smooth corners: buttons and pictures are rounded, nothing is cut, focus ring sits outside; imps stay pixel art', async () => {
    await size(1440); await go('/');
    const r = await js(`(()=>{const rule=sel=>[...document.styleSheets].flatMap(s=>[...s.cssRules]).find(x=>x.selectorText===sel)?.style;
      const b=getComputedStyle(document.querySelector('.button')),sc=getComputedStyle(document.querySelector('.scene'));
      return {radius:b.borderRadius,clip:b.clipPath,sceneRadius:sc.borderRadius,sceneClip:sc.clipPath,pixelated:sc.imageRendering,
        crisp:document.querySelector('.scene').getAttribute('shape-rendering'),offset:rule('.button:focus-visible')?.outlineOffset,
        cornerVar:getComputedStyle(document.documentElement).getPropertyValue('--corner-radius').trim(),
        old:[...document.querySelectorAll('.pixel-corners')].length+[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(x=>/polygon\\(/.test(x.cssText)).length}})()`);
    assert.deepEqual(r, { radius: '8px', clip: 'none', sceneRadius: '8px', sceneClip: 'none', pixelated: 'pixelated', crisp: 'crispEdges', offset: '3px', cornerVar: '8px', old: 0 });
  });

  await size(1440);
  await check('every page loads directly with the right tab title and no CSP errors', async () => {
    for (const [path, title] of routes) {
      await go(path);
      assert.equal(await js('document.title'), title, path);
      assert.deepEqual(await js('window.__csp'), [], `${path} CSP violation`);
    }
    assert.deepEqual(errors, []);
  });
  await check('unknown address shows "Page not found"', async () => {
    await go('/no-such-page');
    assert.equal(await js("document.querySelector('h1').textContent"), 'Page not found');
    assert.equal(await js('document.title'), 'Page not found | Club Impz');
  });

  console.log('Navbar and menu (1440px)');
  await go('/');
  await js('ClubSettings.reset()'); // this Chrome profile is reused between runs
  await go('/');
  await check('closed navbar: measured px height, gradient line, logo on the left at 80%, avatar 2% from edge', async () => {
    const m = await metrics();
    assert.ok(Math.abs(m.panel - 1440 * 0.055) < 0.6, `panel ${m.panel}`);
    assert.equal(m.bottomLine, '3px');
    assert.equal(m.image, 'linear-gradient(90deg, rgb(241, 47, 56), rgb(35, 86, 246))'); // brand gradient
    const [avatarRight, radius] = await js("[document.documentElement.clientWidth-document.querySelector('.card-nav__avatar').getBoundingClientRect().right, getComputedStyle(document.querySelector('.card-nav__panel')).borderRadius]");
    assert.ok(Math.abs(avatarRight - 28.8) < 0.6, `${avatarRight}`);
    const L = await logoBox();
    checkLogo(L, '1440');
    assert.ok(Math.abs(L.img.h - 0.8 * L.bar.h) < 0.6, `logo ${L.img.h} vs 80% of ${L.bar.h}`);
    assert.equal(radius, '0px');
  });
  await check('menu: Official Discord Server opens the Discord invite safely in a new tab and closes the menu', async () => {
    await go('/');
    await clickEl('.card-nav__menu'); await settle();
    const r = await js("(()=>{const a=[...document.querySelectorAll('.card-nav__link')].find(l=>l.textContent.startsWith('Official Discord Server'));return [a.getAttribute('href'),a.target,a.rel]})()");
    assert.deepEqual(r, [LINKS.discord, '_blank', 'noopener noreferrer']);
    assert.equal(LINKS.discord, 'https://discord.gg/KgAPCevjtV');
    // Catch the new tab instead of really visiting Discord.
    await js("window.__opened=null;document.addEventListener('click',e=>{const a=e.target.closest('a[target=_blank]');if(a){window.__opened=a.href;e.preventDefault()}},true,{once:true})");
    await js("[...document.querySelectorAll('.card-nav__link')].find(l=>l.textContent.startsWith('Official Discord Server')).click()"); await settle();
    assert.equal(await js('window.__opened'), LINKS.discord);
    assert.equal(await isOpen(), false, 'menu stayed open');
    assert.equal(await js('location.pathname'), '/', 'left the page');
    assert.ok(!PAGES.some(p => p.label === 'Official Discord Server'), 'still has a blank page');
    await go('/'); // fresh page: the next check starts tabbing from the top
  });
  await check('the 12 pages that are not built yet show their name and "Coming soon!"; no other menu page does', async () => {
    const SOON = ['News', 'Imp Customisation', 'Implingz Collection', 'Imp Coin Market', 'Hall of Fame', 'Previous Events',
      'Official Store', 'Imp Coin Vendor', 'Mail Us', 'Planet XYZ', 'Imp Races/Biomes', 'Imp Characters'];
    const found = [];
    for (const page of PAGES) {
      await go(page.path);
      const text = await js("[...document.querySelectorAll('.coming-soon > *')].map(e=>e.textContent)");
      if (text.length) { assert.deepEqual(text, [page.label, 'Coming soon!']); found.push(page.label); }
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `${page.path} scrolls sideways`);
    }
    assert.deepEqual(found.sort(), SOON.sort());
    await go('/'); // fresh page: the next check starts tabbing from the top
  });
  await check('closed menu links are not in the Tab order', async () => {
    await js('document.activeElement.blur()');
    const seen = [];
    for (let i = 0; i < 2; i++) { await key('Tab', 'Tab', 9); seen.push(await js("document.activeElement.className||document.activeElement.tagName")); }
    assert.ok(!seen.some(c => /card-nav__link/.test(c)), seen.join(', '));
    assert.deepEqual(seen.map(c => c.replace(' active', '')), ['card-nav__logo', 'card-nav__icon']); // logo, then Settings
  });
  await check('layout: Settings, Home, Menu, profile on the right; 46px filled squares, 22px symbols, 5px corners', async () => {
    const r = await js(`(()=>{const els=[...document.querySelectorAll('.card-nav__actions > *')].filter(e=>e.offsetWidth);
      const bar=document.querySelector('.card-nav__bar').getBoundingClientRect();
      return {labels:els.map(e=>e.getAttribute('aria-label')),boxes:els.map(e=>{const b=e.getBoundingClientRect();return [b.left,b.width,b.height,b.top+b.height/2]}),
      radii:els.map(e=>getComputedStyle(e).borderRadius),fills:els.map(e=>getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)'||getComputedStyle(e).backgroundImage!=='none'),
      svgs:[...document.querySelectorAll('.card-nav__icon svg:not(.card-nav__menu-close)')].map(s=>s.getBoundingClientRect().width),barCy:bar.top+bar.height/2,
      pageW:document.documentElement.clientWidth}})()`); // the long home page may show a scrollbar
    assert.deepEqual(r.labels, ['Settings', 'Home', 'Menu', 'Account menu']);
    r.boxes.forEach(([, w, h, cy]) => { assert.equal(w, 46); assert.equal(h, 46); assert.ok(Math.abs(cy - r.barCy) < 0.6, 'not vertically centred'); });
    assert.deepEqual(r.radii, ['5px', '5px', '5px', '5px']);
    assert.ok(r.fills.every(Boolean), 'a button has no fill');
    assert.deepEqual(r.svgs, [22, 22, 22]);
    const [last] = r.boxes.slice(-1);
    assert.ok(Math.abs(r.pageW - (last[0] + last[1]) - 28.8) < 0.6, 'profile picture not 2% from the right');
    for (let i = 1; i < r.boxes.length; i++) assert.equal(Math.round(r.boxes[i][0] - r.boxes[i - 1][0] - 46), 16, 'gap');
  });
  await check('Home button goes home without a reload and shows as selected there', async () => {
    await go('/info/news'); await js('window.__noReload = true');
    assert.equal(await js("document.querySelector('[aria-label=Home]').getAttribute('aria-current')"), null);
    await clickEl('[aria-label=Home]'); await settle();
    assert.equal(await js('location.pathname'), '/');
    assert.equal(await js('window.__noReload'), true);
    assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=Home] path')).stroke"), 'rgb(24, 24, 27)', 'symbol not flat dark');
    assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=Home]')).backgroundColor"), 'rgb(228, 228, 231)', 'button not light grey');
    assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=Home]')).backgroundImage"), 'none', 'gradient on button');
  });
  await check('card links start level under every title (no auto top margin)', async () => {
    await clickEl('.card-nav__menu'); await settle();
    // Each row of cards (title tops level) has its links level too.
    const rows = await js("[...document.querySelectorAll('.card-nav__card')].map(c=>[Math.round(c.getBoundingClientRect().top),Math.round(c.querySelector('.card-nav__links').getBoundingClientRect().top)])");
    const byRow = Object.groupBy(rows, ([cardTop]) => cardTop);
    for (const row of Object.values(byRow)) assert.equal(new Set(row.map(([, linkTop]) => linkTop)).size, 1, `tops ${rows}`);
    assert.equal(Object.keys(byRow).length, 2, 'two rows of three');
    assert.deepEqual(await js("[...document.querySelectorAll('.card-nav__label')].map(l=>l.textContent)"), ['Information', 'Club Tools', 'The Community', 'Stores', 'Contact Us', 'Lore']);
    await key('Escape', 'Escape', 27); await settle();
  });
  await check('opens over the page without moving it; gradient line on the expanded bottom', async () => {
    const before = await metrics();
    await clickEl('.card-nav__menu'); await settle();
    assert.ok(await isOpen());
    const after = await metrics();
    assert.ok(after.panel > before.panel + 100, `panel ${after.panel}`);
    assert.equal(after.mainTop, before.mainTop);
    assert.equal(after.bottomLine, '3px');
    const [contentBottom, panelInnerBottom] = await js("[document.querySelector('.card-nav__content').getBoundingClientRect().bottom, document.querySelector('.card-nav__panel').getBoundingClientRect().bottom-3]");
    assert.ok(Math.abs(contentBottom - panelInnerBottom) < 1, `${contentBottom} vs ${panelInnerBottom}`);
    assert.equal(await js("getComputedStyle(document.querySelector('.card-nav__menu-close')).opacity"), '1'); // ✕ shown
  });
  await check('home page: no card filled; only the logo and Home button are marked current', async () => {
    assert.equal(await js("document.querySelectorAll('.card-nav__card[data-current]').length"), 0);
    assert.deepEqual(await js("[...document.querySelectorAll('[aria-current=page]')].map(e=>e.classList[0])"), ['card-nav__logo', 'card-nav__icon']);
  });
  await check('Escape closes and returns focus to the Menu button', async () => {
    await key('Escape', 'Escape', 27); await settle();
    assert.equal(await isOpen(), false);
    assert.equal(await js('document.activeElement.className'), 'card-nav__icon card-nav__menu');
  });
  await check('clicking outside closes', async () => {
    await clickEl('.card-nav__menu'); await settle(); assert.ok(await isOpen());
    await clickAt(700, 880); await settle();
    assert.equal(await isOpen(), false);
  });
  await check('choosing a link changes page without a full reload, then closes', async () => {
    await js('window.__noReload = true');
    await clickEl('.card-nav__menu'); await settle();
    await clickEl('a[href="/tools/3d-models"]'); await settle();
    assert.equal(await js('location.pathname'), '/tools/3d-models');
    assert.equal(await js('window.__noReload'), true);
    assert.equal(await isOpen(), false);
    assert.equal(await js('document.title'), '3D Models | Club Impz');
  });
  await check('current page: card filled with brand gradient, white semi-bold text, arrows + underline white', async () => {
    await clickEl('.card-nav__menu'); await settle();
    const r = await js(`(()=>{const c=[...document.querySelectorAll('.card-nav__card[data-current]')];const a=document.querySelector('[aria-current=page]');
      return {n:c.length,label:c[0]?.querySelector('.card-nav__label').textContent,bg:getComputedStyle(c[0]).backgroundColor,color:getComputedStyle(c[0]).color,
      href:a.getAttribute('href'),deco:getComputedStyle(a).textDecorationLine,all:document.querySelectorAll('[aria-current=page]').length,
      bgImage:getComputedStyle(c[0]).backgroundImage,underline:getComputedStyle(a).textDecorationColor,weight:getComputedStyle(a).fontWeight,
      arrows:[...c[0].querySelectorAll('svg')].map(s=>getComputedStyle(s).color).every(x=>x==='rgb(255, 255, 255)'),
      linkColours:[...c[0].querySelectorAll('.card-nav__link')].every(l=>getComputedStyle(l).color==='rgb(255, 255, 255)'&&getComputedStyle(l).opacity==='1')}})()`);
    assert.deepEqual(r, { n: 1, label: 'Club Tools', bg: 'rgba(0, 0, 0, 0)', color: 'rgb(255, 255, 255)', href: '/tools/3d-models', deco: 'underline', all: 1,
      bgImage: 'linear-gradient(90deg, rgb(241, 47, 56), rgb(35, 86, 246))', underline: 'rgb(255, 255, 255)', weight: '600', arrows: true, linkColours: true });
    await key('Escape', 'Escape', 27); await settle();
  });
  await check('logo goes home without a full reload and is then marked current', async () => {
    await js('window.__noReload = true');
    await clickEl('.card-nav__logo'); await settle();
    assert.equal(await js('location.pathname'), '/');
    assert.equal(await js('window.__noReload'), true);
    assert.equal(await js("document.querySelector('.card-nav__logo').getAttribute('aria-current')"), 'page');
    await go('/info/news');
    assert.equal(await js("document.querySelector('.card-nav__logo').getAttribute('aria-current')"), null);
  });
  await check('menu closes when the logo or Back changes the page', async () => {
    for (const sel of ['.card-nav__logo']) {
      await go('/info/faqs');
      await clickEl('.card-nav__menu'); await settle(); assert.ok(await isOpen());
      await clickEl(sel); await settle();
      assert.equal(await js('location.pathname'), '/');
      assert.equal(await isOpen(), false, sel);
    }
    await clickEl('.card-nav__menu'); await settle();
    await js('history.back()'); await settle();
    assert.equal(await js('location.pathname'), '/info/faqs');
    assert.equal(await isOpen(), false, 'Back button');
  });
  await check('trailing slash or capitals still light up the current card', async () => {
    for (const path of ['/info/faqs/', '/INFO/FAQS']) {
      await go(path);
      assert.equal(await js("document.querySelector('.card-nav__card[data-current] .card-nav__label')?.textContent"), 'Information', path);
    }
  });
  await check('logo goes home', async () => {
    await clickEl('.card-nav__logo'); await settle();
    assert.equal(await js('location.pathname'), '/');
  });

  console.log('Scrolling (temporary tall content, injected by this test only)');
  await go('/info/news');
  await check('navbar stays fixed while scrolling; content starts below it', async () => {
    await js("const d=document.createElement('div');d.id='tall';d.style.height='4000px';document.querySelector('main').appendChild(d)");
    const [tallTop, navBottom] = await js("[document.getElementById('tall').getBoundingClientRect().top, document.querySelector('.card-nav__panel').getBoundingClientRect().bottom]");
    assert.ok(tallTop >= navBottom - 0.5, `${tallTop} < ${navBottom}`);
    await js('window.scrollTo(0, 2000)'); await sleep(100);
    assert.equal(await js('scrollY'), 2000);
    assert.equal(await js("document.querySelector('.card-nav').getBoundingClientRect().top"), 0);
  });
  await check('a new page opens at the top', async () => {
    await clickEl('.card-nav__menu'); await settle();
    await clickEl('a[href="/info/faqs"]'); await settle();
    await js("document.querySelector('main').appendChild(Object.assign(document.createElement('div'),{id:'tall2'})).style.height='4000px'");
    assert.equal(await js('scrollY'), 0);
    await js("document.getElementById('tall2').remove()");
  });

  console.log('Widths');
  for (const [w, h, cols] of [[320, 568, 1], [390, 844, 1], [820, 1180, 2], [1440, 900, 3], [3440, 1440, 3]]) {
    await check(`${w}px: ${cols} card column(s), navbar height re-measured, logo clear (menu closed + open)`, async () => {
      await size(w, h, w < 900);
      await go('/'); await sleep(300);
      const closedLogo = await logoBox();
      checkLogo(closedLogo, `${w} closed`);
      const taps = await js("[...document.querySelectorAll('.card-nav__icon, .card-nav__avatar')].map(e=>Math.min(e.offsetWidth,e.offsetHeight))");
      assert.ok(taps.length === 4 && taps.every(t => t >= 40), `tap sizes ${taps}`);
      console.log(`       logo at ${w}px: ${closedLogo.img.h.toFixed(1)}px tall = ${(100 * closedLogo.img.h / closedLogo.bar.h).toFixed(0)}% of bar`);
      await clickEl('.card-nav__menu'); await settle();
      checkLogo(await logoBox(), `${w} open`);
      const tops = await js("[...document.querySelectorAll('.card-nav__card')].map(c=>Math.round(c.getBoundingClientRect().top))");
      const perRow = tops.filter(t => t === tops[0]).length;
      assert.equal(perRow, cols, `tops ${tops}`);
      const closedExpected = Math.max(w * 0.055, 56);
      await key('Escape', 'Escape', 27); await settle();
      const m = await metrics();
      assert.ok(Math.abs(m.panel - closedExpected) < 0.6, `panel ${m.panel} expected ${closedExpected}`);
      assert.ok(Math.abs(m.mainPad - closedExpected) < 0.6);
    });
  }
  await check('resizing the window updates the bar height (no px/vw mix-up)', async () => {
    await size(2000); await sleep(300);
    assert.ok(Math.abs((await metrics()).panel - 110) < 0.6);
    await size(1000); await sleep(300);
    assert.ok(Math.abs((await metrics()).panel - 56) < 0.6);
  });
  await check('short phone screen: menu fits the screen and scrolls inside itself', async () => {
    await size(390, 420, true); await go('/'); await sleep(300);
    await clickEl('.card-nav__menu'); await settle();
    const r = await js("(()=>{const c=document.querySelector('.card-nav__content'),p=document.querySelector('.card-nav__panel');return {sh:c.scrollHeight,ch:c.clientHeight,pb:p.getBoundingClientRect().bottom,ih:innerHeight,ov:getComputedStyle(c).overflowY}})()");
    assert.ok(r.sh > r.ch, `content ${r.sh} <= ${r.ch}`);
    assert.ok(r.pb <= r.ih + 1, `panel bottom ${r.pb} > ${r.ih}`);
    assert.equal(r.ov, 'auto');
    await js("document.querySelector('.card-nav__content').scrollTop = 9999");
    assert.ok(await js("document.querySelector('.card-nav__content').scrollTop") > 0);
    await key('Escape', 'Escape', 27); await settle();
  });

  console.log('Home page');
  await check('hero title and its three buttons go to the right addresses', async () => {
    await size(1440); await go('/');
    assert.equal(await js("document.querySelector('h1').textContent"), 'Club Impz');
    assert.deepEqual(await js("[...document.querySelectorAll('.hero .button')].map(a=>[a.textContent,a.getAttribute('href'),a.target])"),
      [['Start Playing', LINKS.play, ''], ['Join the Community', LINKS.discord, '_blank'], ['View Collection', LINKS.collection, '_blank']]);
    assert.ok(Object.values(LINKS).every(link => link.startsWith('https://')));
    assert.deepEqual(await js("[...document.querySelectorAll('h2')].map(h=>h.textContent)"), ['What is Club Impz?', 'The Imp Collection']);
  });
  await check('heading font and banner picture load from our own site', async () => {
    assert.ok(await js("document.fonts.ready.then(()=>[...document.fonts].some(f=>f.family.includes('Gasoek')&&f.status==='loaded'))"));
    assert.ok(await js("performance.getEntriesByType('resource').some(r=>/homepage_banner-.*webp/.test(r.name))"));
    assert.deepEqual(await js('window.__csp'), []);
  });
  await check('banner picture behind the Club Impz title and the three buttons', async () => {
    assert.match(await js("getComputedStyle(document.querySelector('.hero')).backgroundImage"), /homepage_banner-.*\.webp/);
    const front = await js(`[...document.querySelectorAll('.hero__title, .hero__buttons .button')].map(e=>{const r=e.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.contains(hit)})`);
    assert.deepEqual(front, [true, true, true, true]);
  });
  await check('"Mix the traits" draws nine new imps', async () => {
    const grid = "document.querySelector('.mixer__grid').innerHTML";
    const before = await js(grid);
    await js("document.querySelector('.mixer button').click()"); await sleep(100);
    assert.notEqual(await js(grid), before);
    assert.equal(await js("document.querySelectorAll('.mixer__tile').length"), 9);
  });
  await check('home page never scrolls sideways (320, 390, 820, 1440, 3440px)', async () => {
    for (const w of [320, 390, 820, 1440, 3440]) {
      await size(w, 900, w < 900); await sleep(150);
      assert.ok(await js("[...document.querySelectorAll('.home a, .home button, .home h1, .home h2, .home p')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})"), `${w}px`);
    }
  });

  await check('home page follows the settings: light, high contrast, easy font, reduce motion, big text on phones', async () => {
    await size(1440); await go('/');
    const look = () => js(`({band:getComputedStyle(document.querySelector('.section')).backgroundColor,text:getComputedStyle(document.querySelector('.section h2')).color,
      font:getComputedStyle(document.querySelector('.section h2')).fontFamily,edge:getComputedStyle(document.querySelector('.button--dark')).boxShadow,
      bob:getComputedStyle(document.querySelector('.scene__thought')).animationName})`);
    let r = await look();
    assert.deepEqual([r.band, r.text, r.bob], ['rgb(41, 39, 47)', 'rgb(244, 244, 245)', 'bob'], 'dark');
    await js("ClubSettings.set('theme','light')"); r = await look();
    assert.deepEqual([r.band, r.text], ['rgb(233, 231, 239)', 'rgb(24, 24, 27)'], 'light');
    await js("ClubSettings.set('contrast','on')"); r = await look();
    assert.equal(r.band, 'rgb(255, 255, 255)'); assert.match(r.edge, /rgb\(0, 0, 0\)/, 'no button edge in high contrast');
    await js("ClubSettings.reset();ClubSettings.set('easyFont','on');ClubSettings.set('motion','reduce')"); r = await look();
    assert.match(r.font, /^Verdana/); assert.equal(r.bob, 'none');
    for (const w of [320, 390]) {
      await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('spacing','roomy')");
      await size(w, 800, true); await go('/');
      assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth && innerWidth === document.documentElement.clientWidth'), `${w}px scrolls sideways`);
    }
    await js('ClubSettings.reset()'); await size(1440);
  });

  console.log('Accounts (signed out, nothing submitted)');
  await size(1440); await go('/');
  const menuOpen = () => js("document.querySelector('.profile-menu').matches(':popover-open')");
  await check('profile picture opens a glass menu under it on the right: Log In, Sign Up', async () => {
    await clickEl('.card-nav__avatar'); await sleep(150);
    assert.ok(await menuOpen());
    const r = await js(`(()=>{const m=document.querySelector('.profile-menu'),b=m.getBoundingClientRect(),a=document.querySelector('.card-nav__avatar').getBoundingClientRect(),nav=document.querySelector('.card-nav__panel').getBoundingClientRect();
      return {items:[...m.querySelectorAll('.profile-menu__item')].map(i=>i.textContent),blur:getComputedStyle(m).backdropFilter,top:b.top,navBottom:nav.bottom,right:b.right,avRight:a.right}})()`);
    assert.deepEqual(r.items, ['Log In', 'Sign Up']);
    assert.match(r.blur, /blur/);
    assert.ok(r.top >= r.navBottom && r.top - r.navBottom < 20, `top ${r.top} vs navbar ${r.navBottom}`);
    assert.ok(Math.abs(r.right - r.avRight) < 1, `right ${r.right} vs avatar ${r.avRight}`);
  });
  await check('profile menu closes with Escape and with a click outside', async () => {
    await key('Escape', 'Escape', 27); await sleep(150);
    assert.equal(await menuOpen(), false, 'Escape');
    await clickEl('.card-nav__avatar'); await sleep(150);
    await clickAt(1100, 300); await sleep(150); // empty part of the hero, away from its buttons
    assert.equal(await menuOpen(), false, 'outside click');
  });
  await check('profile menu by keyboard: Enter opens, Tab reaches Log In, Enter goes there without reload', async () => {
    await js('window.__noReload = true');
    await js("document.querySelector('.card-nav__avatar').focus()");
    await key('Enter', 'Enter', 13); await sleep(150);
    assert.ok(await menuOpen());
    await key('Tab', 'Tab', 9);
    assert.equal(await js('document.activeElement.textContent'), 'Log In');
    await key('Enter', 'Enter', 13); await settle();
    assert.equal(await js('location.pathname'), '/login');
    assert.equal(await js('window.__noReload'), true);
    assert.equal(await menuOpen(), false);
  });
  await check('account pages have titles; My Profile sends signed-out visitors to Log In', async () => {
    for (const [path, title] of [['/signup', 'Sign Up | Club Impz'], ['/login', 'Log In | Club Impz'], ['/forgot-password', 'Forgot Password | Club Impz'],
      ['/reset-password', 'Set New Password | Club Impz'], ['/terms', 'Terms | Club Impz'], ['/privacy', 'Privacy Policy | Club Impz']]) {
      await go(path);
      assert.equal(await js('document.title'), title, path);
    }
    await go('/profile');
    assert.equal(await js('location.pathname'), '/login');
  });
  await check('Set New Password refuses visits that did not come from a reset email', async () => {
    await go('/reset-password');
    assert.equal(await js("document.querySelector('#rp-password')"), null, 'password form shown');
    assert.match(await js("document.querySelector('[role=alert]').textContent"), /expired or was already used/);
  });
  await check('Terms and Privacy show the full wording from src/legal, with safe links and nothing marked as a draft', async () => {
    for (const [path, file, title] of [['/terms', 'terms', 'Terms'], ['/privacy', 'privacy-policy', 'Privacy Policy']]) {
      const source = readFileSync(new URL(`../src/legal/${file}.md`, import.meta.url), 'utf8');
      const plain = source.replace(/^\|[\s|-]+\|$/gm, '').replace(/\]\(https:[^)]*\)|^#+ |^- |[*[\]|]/gm, '').replace(/\s+/g, '');
      for (const width of [1440, 360]) {
        await size(width, 900, width < 800); await go(path);
        assert.equal(await js("document.querySelector('.legal-page').textContent.replace(/\\s+/g,'')"), plain, `${path} text`);
        assert.equal(await js("document.querySelector('h1').textContent"), title);
        assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `${path} scrolls sideways at ${width}`);
        assert.ok(await js("[...document.querySelectorAll('.legal-page a')].every(a=>a.protocol==='https:'&&a.target==='_blank'&&a.rel==='noopener noreferrer')"));
      }
      assert.doesNotMatch(source, /draft/i);
    }
    await size(1440, 900);
  });
  await check('the site and the newest database migration ask for the same Terms version', async () => {
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const versions = readdirSync(dir).sort().map(f => /function public\.current_terms_version\(\)[\s\S]*?select '([^']+)'/.exec(readFileSync(new URL(f, dir), 'utf8'))?.[1]).filter(Boolean);
    assert.equal(versions.at(-1), TERMS_VERSION);
  });
  await check('Sign Up: choosing "Under 13" wipes the form, shows a polite message and sends nothing', async () => {
    await go('/signup');
    const type = async (sel, text) => { await js(`document.querySelector('${sel}').focus()`); await send('Input.insertText', { text }); };
    await type('#su-username', 'kid_player'); await type('#su-email', 'kid@example.com'); await type('#su-password', 'a-long-password-1');
    await js("const s=document.querySelector('#su-age');s.value='under_13';s.dispatchEvent(new Event('change',{bubbles:true}))");
    await sleep(100);
    const r = await js(`({u:document.querySelector('#su-username').value,e:document.querySelector('#su-email').value,p:document.querySelector('#su-password').value,
      msg:document.querySelector('[role=status]')?.textContent??'',disabled:document.querySelector('.form__button').disabled,country:!!document.querySelector('#su-country'),sent:window.__sent.filter(u=>u.includes('supabase'))})`);
    assert.deepEqual([r.u, r.e, r.p], ['', '', ''], 'fields not wiped');
    assert.match(r.msg, /13 or older/);
    assert.equal(r.disabled, true);
    assert.equal(r.country, false);
    assert.deepEqual(r.sent, [], 'something was sent to Supabase');
  });
  await check('Sign Up form fits a 320px phone with no sideways scrolling', async () => {
    await size(320, 640, true); await go('/signup'); await sleep(200);
    assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'page scrolls sideways');
    await clickEl('.card-nav__avatar'); await sleep(150);
    const [l, r] = await js("(()=>{const b=document.querySelector('.profile-menu').getBoundingClientRect();return [b.left,b.right]})()");
    assert.ok(l >= 0 && r <= 320, `menu ${l}-${r} off screen`);
    await key('Escape', 'Escape', 27);
    await size(1440);
  });

  console.log('Settings panel');
  await size(1440); await go('/'); await js('ClubSettings.reset()'); await go('/');
  const panelOf = () => js("document.querySelector('.card-nav').dataset.panel ?? null");
  const titles = () => js("[...document.querySelectorAll('.card-nav__label')].map(l=>l.textContent)");
  const html = () => js('({...document.documentElement.dataset})');
  const saved = () => js("JSON.parse(localStorage.getItem('club-impz-settings'))");
  const pick = text => js(`[...document.querySelectorAll('.settings__option, .settings__row')].find(l=>l.textContent.trim().replace(/\\s+/g,' ').endsWith(${JSON.stringify(text)})||l.textContent.trim().startsWith(${JSON.stringify(text)})).click()`);
  const pickIn = (group, text) => js(`[...document.querySelectorAll('fieldset')].find(f=>f.querySelector('legend').textContent===${JSON.stringify(group)})
    .querySelectorAll('.settings__option').forEach(l=>{ if (l.textContent.trim()===${JSON.stringify(text)}) l.click(); })`);
  const toggle = label => js(`[...document.querySelectorAll('.settings__row')].find(l=>l.querySelector('.settings__name').textContent===${JSON.stringify(label)}).click()`);

  await check('Settings opens the same panel with four cards: Colours, Fonts, Sounds, Other', async () => {
    await clickEl('[aria-label=Settings]'); await settle();
    assert.equal(await panelOf(), 'settings');
    assert.deepEqual(await titles(), ['Colours', 'Fonts', 'Sounds', 'Other']);
    assert.equal(await js("document.querySelector('[aria-label=Settings]').getAttribute('aria-expanded')"), 'true');
    assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=Settings] path')).stroke"), 'rgb(24, 24, 27)', 'symbol not flat');
    assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=Menu] path')).stroke"), 'rgb(244, 244, 245)', 'unselected Menu changed');
    assert.match(await js("getComputedStyle(document.querySelector('.settings-card')).backgroundColor"), /^rgb\((42, 42, 42|49, 49, 49)\)$/, 'not the menu card style'); // card or card hover
  });
  await check('Menu and Settings swap smoothly (panel stays open, height eases), only one open', async () => {
    const before = (await metrics()).panel;
    await clickEl('.card-nav__menu'); await sleep(120);
    assert.equal(await panelOf(), 'menu');
    const mid = (await metrics()).panel;
    assert.ok(mid > 150, `panel collapsed during the swap (${mid})`);
    await settle();
    const after = (await metrics()).panel;
    assert.ok(Math.abs(mid - before) > 1 && Math.abs(mid - after) > 1, `no in-between height: ${before} → ${mid} → ${after}`);
    assert.deepEqual(await titles(), ['Information', 'Club Tools', 'The Community', 'Stores', 'Contact Us', 'Lore']);
    assert.equal(await js("document.querySelector('[aria-label=Settings]').getAttribute('aria-expanded')"), 'false');
    await clickEl('[aria-label=Settings]'); await settle();
    assert.equal(await panelOf(), 'settings');
    assert.equal(await isOpen(), false);
  });
  await check('profile menu and the panel never open together', async () => {
    await clickEl('.card-nav__avatar'); await sleep(200);
    assert.ok(await menuOpen()); assert.equal(await panelOf(), null, 'panel stayed open');
    await settle();
    await clickEl('[aria-label=Settings]'); await settle();
    assert.equal(await menuOpen(), false, 'profile menu stayed open'); assert.equal(await panelOf(), 'settings');
  });
  await check('closes with the Settings button, Escape (focus returns) and a click outside', async () => {
    await clickEl('[aria-label=Settings]'); await settle(); assert.equal(await panelOf(), null, 'button');
    await clickEl('[aria-label=Settings]'); await settle();
    await key('Escape', 'Escape', 27); await settle();
    assert.equal(await panelOf(), null, 'Escape');
    assert.equal(await js("document.activeElement.getAttribute('aria-label')"), 'Settings');
    await clickEl('[aria-label=Settings]'); await settle();
    await clickAt(700, 880); await settle();
    assert.equal(await panelOf(), null, 'outside click');
  });
  await check('defaults: Dark, off switches, Normal text, 100% volume; motion follows the device', async () => {
    assert.deepEqual(await html(), { theme: 'dark', contrast: 'off', transparency: 'normal', textSize: 'normal', easyFont: 'off', spacing: 'normal', motion: 'normal' });
    assert.equal(await saved(), null, 'saved before any change');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await go('/'); assert.equal((await html()).motion, 'reduce');
    await send('Emulation.setEmulatedMedia', { features: [] });
    await go('/');
  });
  await check('every option applies instantly and changing one does not close the panel', async () => {
    await clickEl('[aria-label=Settings]'); await settle();
    const bg = () => js("getComputedStyle(document.body).backgroundColor");
    await pickIn('Theme', 'Light'); assert.equal((await html()).theme, 'light'); assert.equal(await bg(), 'rgb(246, 246, 247)');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await pickIn('Theme', 'Match device'); assert.equal((await html()).theme, 'dark', 'device dark');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); await sleep(100);
    assert.equal((await html()).theme, 'light', 'follows a live device change');
    await send('Emulation.setEmulatedMedia', { features: [] });
    await pickIn('Theme', 'Dark'); assert.equal(await bg(), 'rgb(30, 30, 30)');
    await toggle('High contrast'); assert.equal(await bg(), 'rgb(0, 0, 0)');
    await toggle('High contrast'); assert.equal((await html()).contrast, 'off');
    await toggle('Reduce see-through effects');
    assert.equal(await js("getComputedStyle(document.querySelector('.profile-menu')).backdropFilter"), 'none');
    await toggle('Reduce see-through effects');
    for (const [text, px] of [['Small', '14px'], ['Large', '18px'], ['Extra large', '22px'], ['Normal', '16px']]) {
      await pickIn('Text size', text);
      assert.equal(await js('getComputedStyle(document.documentElement).fontSize'), px, text);
    }
    await toggle('Easy-to-read font'); assert.match(await js('getComputedStyle(document.body).fontFamily'), /^Verdana/);
    await toggle('Easy-to-read font');
    await pickIn('Text spacing', 'Roomy'); assert.equal(await js("getComputedStyle(document.querySelector('.card-nav__label')).letterSpacing"), '2.04px');
    await pickIn('Text spacing', 'Normal');
    await toggle('Mute all'); assert.equal((await saved()).mute, 'on');
    await toggle('Reduce motion'); assert.equal((await html()).motion, 'reduce');
    await toggle('Reduce motion');
    await js("document.querySelector('.settings__slider').focus()"); await key('ArrowLeft', 'ArrowLeft', 37); await key('ArrowLeft', 'ArrowLeft', 37);
    assert.equal((await saved()).volume, 90);
    // Chrome can't report a slider's inner parts, so check what paints them: white fill/handle, dim grey rest, no red.
    const slider = () => js(`(()=>{const e=document.querySelector('.settings__slider'),v=n=>getComputedStyle(e).getPropertyValue(n).trim();
      return {fill:v('--slider-fill'),track:v('--slider-track'),level:e.style.getPropertyValue('--level'),look:getComputedStyle(e).appearance,accent:getComputedStyle(e).accentColor}})()`);
    assert.deepEqual(await slider(), { fill: '#fff', track: '#52525b', level: '0.9', look: 'none', accent: 'auto' });
    await js("ClubSettings.set('theme','light')");
    assert.equal((await slider()).fill, '#18181b', 'slider vanishes in light');
    await js("ClubSettings.set('theme','dark')");
    assert.equal(await js("document.querySelector('.settings__value').textContent"), '90%');
    assert.equal(await panelOf(), 'settings', 'panel closed while changing settings');
    assert.equal(await js("document.querySelectorAll('audio, video').length"), 0, 'audio added');
  });
  await check('choices survive a refresh and apply before the app starts (no flash, no inline script)', async () => {
    await pickIn('Theme', 'Light'); await pickIn('Text size', 'Large');
    const page = await (await fetch(BASE + '/')).text();
    const bootAt = page.indexOf('<script src="/site-settings.js"></script>');
    assert.ok(bootAt > 0 && bootAt < page.indexOf('type="module"'), 'settings script must come first, without async/defer');
    assert.doesNotMatch(page, /<script>[^<]/, 'inline script');
    // Record the theme at the moment the first module script runs: it must already be set.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "document.addEventListener('readystatechange',()=>{if(document.readyState==='interactive'&&!window.__firstTheme)window.__firstTheme=document.documentElement.dataset.theme||'none'})" });
    await go('/');
    assert.equal(await js('window.__firstTheme'), 'light', 'theme not applied before the page appeared');
    assert.equal((await html()).textSize, 'large');
    assert.deepEqual(await js('window.__csp'), []);
  });
  await check('missing, unknown or broken saved values fall back to defaults', async () => {
    await js(`localStorage.setItem('club-impz-settings', JSON.stringify({theme:'"><script>', contrast:'on', textSize:99, volume:250, spacing:'roomy', extra:'x'}))`);
    await go('/');
    const r = await js('ClubSettings.get()');
    assert.deepEqual([r.theme, r.contrast, r.textSize, r.volume, r.spacing, 'extra' in r], ['dark', 'on', 'normal', 100, 'roomy', false]);
    await js("localStorage.setItem('club-impz-settings', '{not json')"); await go('/');
    assert.equal((await js('ClubSettings.get()')).theme, 'dark');
  });
  await check('only chosen settings are saved, so Reduce motion keeps following the device', async () => {
    await js('ClubSettings.reset()'); await go('/');
    await js("ClubSettings.set('theme','light')");
    assert.deepEqual(await saved(), { theme: 'light' });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await sleep(100);
    assert.equal((await html()).motion, 'reduce', 'stopped following the device');
    await send('Emulation.setEmulatedMedia', { features: [] }); await sleep(100);
    await js('ClubSettings.reset()');
  });
  await check('if the settings file fails to load, the site still works (default look)', async () => {
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*site-settings.js'] });
    try {
      await go('/info/news');
      assert.equal(await js("document.querySelectorAll('.card-nav__icon, .card-nav__avatar').length"), 4, 'navbar missing');
      assert.equal(await js('document.title'), 'News | Club Impz');
      await clickEl('[aria-label=Settings]'); await settle();
      assert.deepEqual(await titles(), ['Colours', 'Fonts', 'Sounds', 'Other']);
    } finally {
      await send('Network.setBlockedURLs', { urls: [] });
      await go('/');
    }
  });
  await check('Reset asks to confirm; Cancel keeps, Reset restores defaults', async () => {
    await js("ClubSettings.set('theme','light')"); await go('/');
    await clickEl('[aria-label=Settings]'); await settle();
    await js("[...document.querySelectorAll('.settings__button')].find(b=>b.textContent==='Reset to default').click()"); await sleep(50);
    assert.equal(await js('document.activeElement.textContent'), 'Reset', 'focus on the confirm button');
    await js("[...document.querySelectorAll('.settings__button')].find(b=>b.textContent==='Cancel').click()"); await sleep(50);
    assert.equal((await html()).theme, 'light', 'Cancel reset things');
    await js("[...document.querySelectorAll('.settings__button')].find(b=>b.textContent==='Reset to default').click()"); await sleep(50);
    await js("[...document.querySelectorAll('.settings__button')].find(b=>b.textContent==='Reset').click()"); await sleep(50);
    assert.equal((await html()).theme, 'dark');
    assert.equal(await saved(), null);
    assert.equal(await js("document.querySelector('[role=status]').textContent"), 'Settings reset.');
    assert.equal(await panelOf(), 'settings');
  });
  await check('chosen options are highlighted grey (no tick); faint lines between settings', async () => {
    await js("ClubSettings.reset()"); await sleep(400); // colours fade over 0.2s
    const look = () => js(`(()=>{const c=[...document.querySelectorAll('.settings__option')].find(l=>l.querySelector('input').checked);
      return {bg:getComputedStyle(c).backgroundColor,img:getComputedStyle(c).backgroundImage,ticks:c.querySelectorAll('svg').length,
      lines:[...document.querySelectorAll('.settings-card .settings__item + .settings__item')].map(e=>getComputedStyle(e).borderTopStyle)}})()`);
    let r = await look();
    assert.deepEqual([r.bg, r.img, r.ticks], ['rgb(228, 228, 231)', 'none', 0], 'dark mode');
    assert.ok(r.lines.length >= 6 && r.lines.every(x => x === 'solid'), `lines ${r.lines}`);
    await js("ClubSettings.set('theme','light')"); await sleep(400); r = await look();
    assert.equal(r.bg, 'rgb(39, 39, 42)', 'light mode');
    await js("ClubSettings.reset()");
  });
  await check('keyboard only: Tab into the cards, arrows change a choice, Space flips a switch', async () => {
    await js("document.querySelector('[aria-label=Settings]').focus()");
    const order = [];
    for (let i = 0; i < 4; i++) { await key('Tab', 'Tab', 9); order.push(await js("document.activeElement.getAttribute('aria-label')||document.activeElement.type")); }
    assert.deepEqual(order, ['Home', 'Menu', 'Account menu', 'radio'], order.join(', '));
    await key('ArrowRight', 'ArrowRight', 39);
    assert.equal((await html()).theme, 'light');
    await key('Tab', 'Tab', 9); await key(' ', 'Space', 32);
    assert.equal((await html()).contrast, 'on');
    assert.ok(await js("getComputedStyle(document.querySelector('.settings__row:has(input:focus-visible) .settings__switch')).outlineStyle==='solid'"), 'no focus ring');
    await js('ClubSettings.reset()');
  });
  await check('screen readers: every control has a clear name and role', async () => {
    await send('Accessibility.enable');
    const { nodes } = await send('Accessibility.getFullAXTree');
    const named = role => nodes.filter(n => n.role?.value === role && !n.ignored).map(n => n.name?.value);
    assert.deepEqual(named('switch'), ['High contrast', 'Reduce see-through effects', 'Easy-to-read font', 'Mute all', 'Reduce motion']);
    assert.deepEqual(named('radio'), ['Dark', 'Light', 'Match device', 'Small', 'Normal', 'Large', 'Extra large', 'Normal', 'Roomy']);
    assert.deepEqual(named('slider'), ['Master volume']);
    assert.ok(named('group').includes('Theme') && named('group').includes('Text size') && named('group').includes('Text spacing'), 'choice groups unnamed');
    assert.ok(named('button').includes('Settings') && named('link').includes('Home'), 'navbar buttons unnamed');
  });
  await check('text contrast is at least 4.5:1 in dark, light and both high contrast modes', async () => {
    const report = [];
    for (const [theme, contrast] of [['dark', 'off'], ['light', 'off'], ['dark', 'on'], ['light', 'on']]) {
      await js(`ClubSettings.set('theme','${theme}');ClubSettings.set('contrast','${contrast}')`); await sleep(50);
      const r = await js(`(()=>{const v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
        const rgb=c=>{const d=document.createElement('div');d.style.color=c;document.body.appendChild(d);const m=getComputedStyle(d).color.match(/[\\d.]+/g).map(Number);d.remove();return m};
        const lum=c=>{const [r,g,b]=rgb(c).map(x=>{x/=255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4});return 0.2126*r+0.7152*g+0.0722*b};
        const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return +((x+0.05)/(y+0.05)).toFixed(2)};
        const ends=v('--brand-gradient').match(/#[0-9A-Fa-f]{6}|rgb\\([^)]*\\)/g)||[v('--brand-red'),v('--brand-blue')];
        return {chosen:ratio(v('--choice-selected-text'),v('--choice-selected-bg')),text:ratio(v('--color-text'),v('--color-bg')),cardText:ratio(v('--color-text'),v('--color-card')),controlText:ratio(v('--color-text'),v('--control-bg')),
          muted:ratio(v('--color-muted'),v('--color-bg')),errorOnCard:ratio(v('--color-error'),v('--color-card')),successOnCard:ratio(v('--color-success'),v('--color-card')),
          whiteOnGradient:Math.min(...ends.map(e=>ratio('#FFFFFF',e)))}})()`);
      report.push(`${theme}${contrast === 'on' ? '+HC' : ''} ${JSON.stringify(r)}`);
      const { whiteOnGradient, ...text } = r;
      for (const [name, value] of Object.entries(text)) assert.ok(value >= 4.5, `${theme}/${contrast} ${name} ${value}`);
      if (contrast === 'on') assert.ok(whiteOnGradient >= 4.5, `high contrast gradient ${whiteOnGradient}`);
    }
    report.forEach(line => console.log(`       ${line}`));
    await js('ClubSettings.reset()');
  });
  for (const [w, h, cols] of [[320, 640, 1], [390, 844, 1], [820, 1180, 2], [1440, 900, 4], [3440, 1440, 4]]) {
    await check(`${w}px with Extra large text and Roomy spacing: settings fit, ${cols} column(s), navbar clear`, async () => {
      await size(w, h, w < 900); await go('/');
      await js("ClubSettings.set('textSize','xlarge');ClubSettings.set('spacing','roomy')");
      await clickEl('[aria-label=Settings]'); await settle();
      const r = await js(`(()=>{const cards=[...document.querySelectorAll('.settings-card')];const tops=cards.map(c=>Math.round(c.getBoundingClientRect().top));
        const over=[...document.querySelectorAll('.settings-card *')].filter(e=>e.getBoundingClientRect().right>innerWidth+0.5||e.getBoundingClientRect().left<-0.5).map(e=>e.className||e.tagName);
        const c=document.querySelector('.card-nav__content');return {perRow:tops.filter(t=>t===tops[0]).length,over,pageX:document.documentElement.scrollWidth<=innerWidth,
        fits:document.querySelector('.card-nav__panel').getBoundingClientRect().bottom<=innerHeight+1,scrolls:c.scrollHeight<=c.clientHeight||getComputedStyle(c).overflowY==='auto'}})()`);
      assert.equal(r.perRow, cols);
      assert.deepEqual(r.over, [], 'something sticks out sideways');
      assert.ok(r.pageX, 'page scrolls sideways');
      assert.ok(r.fits && r.scrolls, 'panel taller than the screen without scrolling');
      checkLogo(await logoBox(), `${w} settings`);
      await js('ClubSettings.reset()'); await key('Escape', 'Escape', 27); await settle();
    });
  }
  await size(1440);

  console.log('Club Calendar');
  const CAL = '/community/club-calendar';
  // Pretend the clock says `iso` on the next page loads (removed again with the returned id).
  const fakeNow = async iso => (await send('Page.addScriptToEvaluateOnNewDocument', { source:
    `{const R=Date,t=R.parse(${JSON.stringify(iso)});globalThis.Date=class extends R{constructor(...a){super(...(a.length?a:[t]))}static now(){return t}}}` })).identifier;
  const realNow = id => send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id });
  const popupOpen = () => js("document.querySelector('.cal-dialog').open");
  const monthShown = () => js("document.querySelector('.cal__month').textContent");
  await size(1440, 900);

  await check('date rules: GMT days, 6 x 7 grid, December to January, hide 3 hours after start, Manila time', async () => {
    const all = cal.prepare(EVENTS);
    const first = all.find(e => e.name === 'Club Impz 1st Official Event');
    assert.equal(first.start.toISOString(), '2027-01-19T19:00:00.000Z');
    assert.equal(cal.fullDate(first.start), 'Tuesday 19 January 2027');
    assert.equal(cal.localTime(first.start, 'Asia/Manila'), 'Wednesday 20 January, 3:00 AM');
    assert.equal(cal.localTime(first.start, 'America/Los_Angeles'), 'Tuesday 19 January, 11:00 AM');
    const grid = cal.monthGrid({ year: 2027, month: 0 });
    assert.equal(grid.length, 42);
    assert.deepEqual([grid[0].key, grid[41].key], ['2026-12-27', '2027-02-06']);
    assert.deepEqual(cal.shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
    assert.deepEqual(cal.shiftMonth({ year: 2027, month: 0 }, -1), { year: 2026, month: 11 });
    const now = new Date('2026-12-26T00:00:00Z');
    assert.deepEqual(cal.parseMonth('2027-13', now), { year: 2026, month: 11 }, 'bad month accepted');
    assert.deepEqual(cal.parseMonth('<b>', now), { year: 2026, month: 11 });
    assert.deepEqual(cal.parseMonth('2027-01', now), { year: 2027, month: 0 });
    assert.ok(cal.upcoming([first], new Date('2027-01-19T21:59:00Z')).length === 1, 'hidden too early');
    assert.ok(cal.upcoming([first], new Date('2027-01-19T22:00:00Z')).length === 0, 'still shown 3 hours after');
    const link = new URL(cal.googleLink(first));
    assert.equal(link.origin + link.pathname, 'https://calendar.google.com/calendar/render');
    assert.equal(link.searchParams.get('dates'), '20270119T190000Z/20270119T200000Z'); // 1 hour, for Google only
    assert.equal(link.searchParams.get('text'), 'Club Impz 1st Official Event');
  });

  await check('January 2027: the event sits on Tuesday 19 January with a gradient edge; 42 days, others faded', async () => {
    await go(`${CAL}?month=2027-01`);
    assert.equal(await js('document.title'), 'Club Calendar | Club Impz');
    assert.equal(await js("document.querySelector('h1').textContent"), 'Club Calendar');
    assert.equal(await js("document.querySelector('.cal-page__intro').textContent"), 'Every Club Impz event in one place. All times are in GMT.');
    assert.equal(await monthShown(), 'January 2027');
    const r = await js(`(()=>{const days=[...document.querySelectorAll('.cal__day')];const day=document.querySelector('[data-date="2027-01-19"]');const ev=day.querySelector('.cal__event');
      return {n:days.length,faded:days.filter(d=>d.hasAttribute('data-faded')).length,first:days[0].dataset.date,withEvents:days.filter(d=>d.querySelector('.cal__event')).map(d=>d.dataset.date),
        name:ev.querySelector('.cal__event-name').textContent,time:ev.querySelector('.cal__event-time').textContent,edge:getComputedStyle(ev).backgroundImage,dots:getComputedStyle(ev.firstChild).textOverflow,
        h:Math.round(day.getBoundingClientRect().height),cols:new Set(days.slice(0,7).map(d=>Math.round(d.getBoundingClientRect().left))).size,
        weekdays:[...document.querySelectorAll('.cal__weekday-long')].map(w=>w.textContent).join(' ')}})()`);
    assert.deepEqual([r.n, r.faded, r.first, r.cols], [42, 11, '2026-12-27', 7]);
    assert.deepEqual(r.withEvents, ['2027-01-19']);
    assert.deepEqual([r.name, r.time, r.dots], ['Club Impz 1st Official Event', '19:00', 'ellipsis']);
    assert.match(r.edge, /linear-gradient\(rgb\(241, 47, 56\), rgb\(35, 86, 246\)\)/);
    assert.equal(r.h, 118);
    assert.equal(r.weekdays, 'Sun Mon Tue Wed Thu Fri Sat');
    assert.deepEqual(await js('window.__csp'), []);
  });

  await check('pop-up: name, date, GMT time, local time, host, place, Google button in a new tab; closes with X', async () => {
    await clickEl('[data-date="2027-01-19"] .cal__event'); await sleep(300);
    assert.ok(await popupOpen());
    const r = await js(`(()=>{const d=document.querySelector('.cal-dialog');const facts=Object.fromEntries([...d.querySelectorAll('dt')].map(t=>[t.textContent,t.nextElementSibling.textContent]));
      const a=d.querySelector('.cal-dialog__add');return {title:d.querySelector('h2').textContent,facts,a:a.textContent,target:a.target,rel:a.rel,href:a.href,bg:getComputedStyle(a).backgroundImage}})()`);
    assert.equal(r.title, 'Club Impz 1st Official Event');
    assert.deepEqual({ ...r.facts, 'Your local time': undefined }, { Date: 'Tuesday 19 January 2027', Time: '19:00 GMT', 'Your local time': undefined, 'Hosted by': 'J00BA', Place: 'Club Impz' });
    assert.ok(r.facts['Your local time']);
    assert.match(r.a, /^Add to Google Calendar/);
    assert.deepEqual([r.target, r.rel], ['_blank', 'noopener noreferrer']);
    assert.ok(r.href.startsWith('https://calendar.google.com/calendar/render?'));
    assert.match(r.bg, /linear-gradient/);
    assert.equal(await js("document.querySelector('.card-nav').inert || getComputedStyle(document.querySelector('.cal-dialog')).position"), 'fixed'); // a real modal on top
    await clickEl('.cal-dialog__close'); await sleep(200);
    assert.equal(await popupOpen(), false);
  });

  await check('Manila visitor: still on 19 January, and "Your local time" says Wednesday 20 January, 3:00 AM', async () => {
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Manila' });
    try {
      await go(`${CAL}?month=2027-01`);
      assert.deepEqual(await js("[...document.querySelectorAll('.cal__day')].filter(d=>d.querySelector('.cal__event')).map(d=>d.dataset.date)"), ['2027-01-19']);
      await clickEl('[data-date="2027-01-19"] .cal__event'); await sleep(300);
      assert.equal(await js("document.querySelector('.cal-dialog__local').textContent"), 'Wednesday 20 January, 3:00 AM');
      await send('Emulation.setTimezoneOverride', { timezoneId: 'America/Los_Angeles' });
      await go(`${CAL}?month=2027-01`);
      await clickEl('[data-date="2027-01-19"] .cal__event'); await sleep(300);
      assert.equal(await js("document.querySelector('.cal-dialog__local').textContent"), 'Tuesday 19 January, 11:00 AM');
      assert.equal(await js("document.querySelector('.cal-dialog dd').textContent"), 'Tuesday 19 January 2027', 'GMT date moved');
    } finally { await send('Emulation.setTimezoneOverride', { timezoneId: '' }); }
  });

  await check('pop-up closes with Escape and with a click outside; focus goes back to the event', async () => {
    await go(`${CAL}?month=2027-01`);
    await js("document.querySelector('[data-date=\"2027-01-19\"] .cal__event').focus()");
    await key('Enter', 'Enter', 13); await sleep(300);
    assert.ok(await popupOpen(), 'Enter did not open it');
    assert.ok(await js("document.querySelector('.cal-dialog').contains(document.activeElement)"), 'focus not in the pop-up');
    await key('Tab', 'Tab', 9);
    assert.ok(await js("document.querySelector('.cal-dialog').contains(document.activeElement)"), 'Tab left the pop-up');
    await key('Escape', 'Escape', 27); await sleep(200);
    assert.equal(await popupOpen(), false, 'Escape');
    assert.ok(await js("document.activeElement.matches('[data-date=\"2027-01-19\"] .cal__event')"), 'focus not returned');
    await clickEl('.cal__up'); await sleep(300);
    assert.ok(await popupOpen(), 'Coming up row');
    await clickAt(20, 450); await sleep(200);
    assert.equal(await popupOpen(), false, 'outside click');
    assert.ok(await js("document.activeElement.matches('.cal__up')"), 'focus not returned to Coming up');
  });

  await check('keyboard: Tab reaches the arrows, Today and the event; arrows work with Enter', async () => {
    await go(`${CAL}?month=2027-01`);
    await js("document.querySelector('.cal-page__intro').setAttribute('tabindex','-1');document.querySelector('.cal-page__intro').focus()");
    const order = [];
    for (let i = 0; i < 5; i++) { await key('Tab', 'Tab', 9); order.push(await js("document.activeElement.getAttribute('aria-label')||document.activeElement.className")); }
    assert.deepEqual(order, ['Previous month', 'Next month', 'cal__control cal__today', 'cal__event', 'cal__up']);
    await js("document.querySelector('[aria-label=\"Next month\"]').focus()");
    await key('Enter', 'Enter', 13); await sleep(100);
    assert.equal(await monthShown(), 'February 2027');
  });

  await check('month arrows: December 2026 → January 2027 → back; the address follows; bad months fall back', async () => {
    await go(`${CAL}?month=2026-12`);
    assert.equal(await monthShown(), 'December 2026');
    await clickEl('[aria-label="Next month"]'); await sleep(100);
    assert.equal(await monthShown(), 'January 2027');
    assert.equal(await js('location.search'), '?month=2027-01');
    assert.equal(await js("document.querySelectorAll('[data-date=\"2027-01-19\"] .cal__event').length"), 1);
    await clickEl('[aria-label="Previous month"]'); await sleep(100);
    await clickEl('[aria-label="Previous month"]'); await sleep(100);
    assert.equal(await monthShown(), 'November 2026');
    await go(`${CAL}?month=2027-13`);
    assert.equal(await monthShown(), cal.monthTitle(cal.parseMonth(null, new Date())));
  });

  await check('opens on the current month; Today comes back to it and outlines today (by GMT)', async () => {
    const id = await fakeNow('2027-01-19T23:30:00Z'); // 07:30 on the 20th in Manila: today is still the 19th in GMT
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Manila' });
    try {
      await go(CAL);
      assert.equal(await monthShown(), 'January 2027', 'did not open on the current month');
      const today = () => js("[...document.querySelectorAll('[aria-current=date]')].map(d=>[d.dataset.date,getComputedStyle(d).boxShadow])");
      let t = await today();
      assert.equal(t.length, 1); assert.equal(t[0][0], '2027-01-19'); assert.match(t[0][1], /0px 0px 0px 2px inset/);
      await clickEl('[aria-label="Next month"]'); await sleep(100); await clickEl('[aria-label="Next month"]'); await sleep(100);
      assert.equal(await monthShown(), 'March 2027', 'next twice');
      assert.deepEqual(await today(), []);
      await clickEl('.cal__today'); await sleep(100);
      assert.equal(await monthShown(), 'January 2027', 'Today');
      assert.equal(await js('location.search'), '', 'Today left a month in the address');
      t = await today(); assert.equal(t[0][0], '2027-01-19');
    } finally { await realNow(id); await send('Emulation.setTimezoneOverride', { timezoneId: '' }); }
  });

  await check('Coming up: soonest first with date block, weekday, time, host, place; gone 3 hours after start', async () => {
    let id = await fakeNow('2027-01-19T21:59:00Z');
    try {
      await go(CAL);
      const r = await js(`(()=>{const b=document.querySelector('.cal__up');return {block:b.querySelector('.cal__date-block').innerText.replace(/\\s+/g,' '),bg:getComputedStyle(b.querySelector('.cal__date-block')).backgroundImage,
        text:[...b.querySelectorAll('.cal__up-name, .cal__up-meta')].map(e=>e.textContent)}})()`);
      assert.equal(r.block, '19 JAN');
      assert.match(r.bg, /linear-gradient/);
      assert.deepEqual(r.text, ['Club Impz 1st Official Event', 'Tuesday · 19:00 GMT', 'Hosted by J00BA · Club Impz']);
    } finally { await realNow(id); }
    id = await fakeNow('2027-01-19T22:00:00Z');
    try {
      await go(CAL);
      assert.equal(await js("document.querySelectorAll('.cal__up').length"), 0);
      assert.equal(await js("document.querySelector('.cal__none').textContent"), 'No upcoming events.');
    } finally { await realNow(id); }
  });

  for (const [w, h, mobile, side] of [[320, 700, true, 'below'], [390, 844, true, 'below'], [820, 1180, true, 'below'], [1440, 900, false, 'right'], [3440, 1440, false, 'right']]) {
    await check(`${w}px: 7 columns, no sideways scrolling, Coming up ${side}${mobile && w < 600 ? ', events as bars, tap a day to open' : ''}`, async () => {
      await size(w, h, mobile); await go(`${CAL}?month=2027-01`);
      const r = await js(`(()=>{const q=s=>{const b=document.querySelector(s).getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}};const days=[...document.querySelectorAll('.cal__day')];
        const name=document.querySelector('.cal__event-name');return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,iw:innerWidth,
        cols:new Set(days.map(d=>Math.round(d.getBoundingClientRect().left))).size,right:Math.max(...days.map(d=>d.getBoundingClientRect().right)),
        grid:q('.cal__grid'),side:q('.cal__side'),nameW:name.getBoundingClientRect().width,bar:q('.cal__event').height,dayH:days[0].getBoundingClientRect().height}})()`);
      assert.ok(r.sw <= r.cw && r.iw === r.cw, `scrolls sideways (${r.sw})`);
      assert.equal(r.cols, 7);
      assert.ok(r.right <= r.cw, 'a day is off screen');
      if (side === 'below') assert.ok(r.side.top > r.grid.bottom, 'Coming up not below');
      else { assert.ok(r.side.left > r.grid.right, 'Coming up not on the right'); assert.equal(Math.round(r.side.width), 340); assert.equal(Math.round(r.dayH), 118); }
      if (w < 600) {
        assert.ok(r.nameW <= 1 && r.bar <= 8, `events show text on a phone (${r.nameW}, ${r.bar})`);
        const [x, y] = await js("(()=>{const r=document.querySelector('[data-date=\"2027-01-19\"]').getBoundingClientRect();return [r.left+4,r.bottom-4]})()");
        await clickAt(x, y); await sleep(300); // a corner of the day, away from the bar
        assert.ok(await popupOpen(), 'tapping the day did not open the event');
        await key('Escape', 'Escape', 27); await sleep(200);
      }
      if (side === 'right') { // stays in view while scrolling
        await js('scrollTo(0, document.scrollingElement.scrollHeight)'); await sleep(100);
        const top = await js("document.querySelector('.cal__side').getBoundingClientRect().top");
        const navbar = await js("document.querySelector('.card-nav').getBoundingClientRect().height");
        if (await js('scrollY') > 300) assert.ok(Math.abs(top - navbar - 16) < 2, `Coming up scrolled away (${top})`);
      }
    });
  }
  await size(1440, 900);

  await check('calendar follows the settings: light, high contrast, see-through, text size, easy font, spacing, motion', async () => {
    await go(`${CAL}?month=2027-01`);
    const look = async () => (await sleep(400), js(`(()=>{const d=document.querySelector('[data-date="2027-01-19"]');const ev=d.querySelector('.cal__event');return {day:getComputedStyle(d).backgroundColor,
      text:getComputedStyle(d).color,ev:getComputedStyle(ev).backgroundColor,edge:getComputedStyle(d).boxShadow,font:getComputedStyle(document.querySelector('.cal__month')).fontFamily,
      size:getComputedStyle(document.querySelector('.cal__num')).fontSize}})()`)); // waits 400ms first: colours fade for 0.2s
    let r = await look();
    assert.deepEqual([r.day, r.text, r.ev], ['rgb(42, 42, 42)', 'rgb(244, 244, 245)', 'rgb(56, 56, 56)']);
    await js("ClubSettings.set('theme','light')"); r = await look();
    assert.deepEqual([r.day, r.text, r.ev], ['rgb(236, 236, 239)', 'rgb(24, 24, 27)', 'rgb(255, 255, 255)']);
    await js("ClubSettings.set('contrast','on')"); r = await look();
    assert.match(r.edge, /rgb\(0, 0, 0\)/, 'no edges in high contrast light');
    await js("ClubSettings.set('theme','dark')"); r = await look();
    assert.deepEqual([r.day, r.ev], ['rgb(0, 0, 0)', 'rgb(0, 0, 0)']); assert.match(r.edge, /rgb\(255, 255, 255\)/);
    await js("ClubSettings.reset();ClubSettings.set('easyFont','on');ClubSettings.set('textSize','xlarge')"); r = await look();
    assert.match(r.font, /^Verdana/); assert.equal(r.size, '20.625px');
    await js("ClubSettings.reset();ClubSettings.set('transparency','reduce');ClubSettings.set('motion','reduce')");
    await clickEl('[data-date="2027-01-19"] .cal__event'); await sleep(100);
    const d = await js("(()=>{const d=document.querySelector('.cal-dialog'),b=getComputedStyle(d,'::backdrop');return {anim:getComputedStyle(d).animationName,blur:b.backdropFilter,bg:b.backgroundColor}})()");
    assert.deepEqual(d, { anim: 'none', blur: 'none', bg: 'rgba(0, 0, 0, 0.85)' });
    await key('Escape', 'Escape', 27); await sleep(100);
    for (const w of [320, 390]) {
      await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('spacing','roomy');ClubSettings.set('easyFont','on')");
      await size(w, 800, true); await go(`${CAL}?month=2027-01`);
      assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth && innerWidth === document.documentElement.clientWidth'), `${w}px scrolls sideways with big text`);
      await clickEl('[data-date="2027-01-19"]'); await sleep(200);
      assert.ok(await js("(()=>{const r=document.querySelector('.cal-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()"), `${w}px pop-up too wide`);
      await key('Escape', 'Escape', 27); await sleep(100);
    }
    await js('ClubSettings.reset()'); await size(1440, 900);
  });

  console.log('FAQs');
  const FAQ = '/info/faqs';
  const faqState = () => js("[...document.querySelectorAll('.faq__question')].map(b=>[b.getAttribute('aria-expanded'),document.getElementById(b.getAttribute('aria-controls')).hidden])");
  const openFaq = q => js(`[...document.querySelectorAll('.faq__question')].find(b=>b.textContent===${JSON.stringify(q)}).click()`);
  await size(1440, 900);

  await check('FAQs: title, intro, 4 groups and all 11 questions in order, all closed', async () => {
    await go(FAQ);
    assert.equal(await js('document.title'), 'FAQs | Club Impz');
    assert.equal(await js("document.querySelector('h1').textContent"), 'FAQs');
    assert.equal(await js("document.querySelector('.faq-page__intro').textContent"), 'Quick answers about Implingz and Club Impz.');
    assert.deepEqual(await js("[...document.querySelectorAll('h2')].map(h=>h.textContent)"),
      ['The Implingz Collection', 'Playing in Club Impz', 'Owning an Imp', 'Community and safety']);
    const questions = await js("[...document.querySelectorAll('.faq__question')].map(b=>b.textContent)");
    assert.equal(questions.length, 11);
    assert.deepEqual(questions, FAQS.flatMap(g => g.questions.map(q => q.q)));
    assert.equal(questions[0], 'What is the Implingz Collection?');
    assert.equal(questions[10], 'Is it safe to connect my wallet?');
    assert.ok((await faqState()).every(([expanded, hidden]) => expanded === 'false' && hidden), 'a question starts open');
    assert.ok(await js("(()=>{const b=document.querySelectorAll('.faq__question');return [...b].every(x=>x.tagName==='BUTTON'&&x.parentElement.tagName==='H3'&&Math.abs(x.getBoundingClientRect().width-x.closest('.faq').getBoundingClientRect().width)<1)})()"), 'not full-width buttons in headings');
    const col = await js("document.querySelector('.faq-group').getBoundingClientRect().width");
    assert.ok(Math.abs(col - 800) < 1, `column ${col}`);
    assert.deepEqual(await js('window.__csp'), []);
  });

  await check('FAQs: a click opens a question (arrow turns), others stay as they are, a second click closes it', async () => {
    await openFaq('What chain are Implingz on?');
    let st = await faqState();
    assert.deepEqual(st[2], ['true', false]);
    assert.equal(st.filter(([e]) => e === 'true').length, 1);
    assert.equal(await js("document.querySelectorAll('.faq__answer')[2].textContent"), 'Implingz are on Robinhood Chain, which uses ETH for network fees.');
    await sleep(400);
    assert.match(await js("getComputedStyle(document.querySelectorAll('.faq__arrow')[2]).rotate"), /^180deg$/);
    await openFaq('What bonuses do Impz give me in Club Impz?');
    st = await faqState();
    assert.deepEqual([st[2][0], st[7][0]], ['true', 'true'], 'more than one can be open');
    assert.deepEqual(await js("[...document.querySelectorAll('.faq__answer')[7].querySelectorAll('li')].map(l=>l.textContent)"), [
      'XP boosts, to help you level up faster', 'In-game currency boosts, to help you earn more as you play',
      'Imp customisation, so you can style your own Imp using the traits you own and show off your collection']);
    await openFaq('What chain are Implingz on?');
    st = await faqState();
    assert.deepEqual(st[2], ['false', true]);
    assert.equal(st[7][0], 'true');
  });

  await check('FAQs by keyboard: Tab reaches each question, Enter and Space open and close', async () => {
    await go(FAQ);
    await js("document.querySelector('.faq__question').focus()");
    await key('Enter', 'Enter', 13); await sleep(50);
    assert.equal((await faqState())[0][0], 'true', 'Enter');
    await key('Tab', 'Tab', 9);
    assert.equal(await js('document.activeElement.textContent'), 'When was Implingz released?', 'Tab skipped to the wrong place');
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...(type === 'keyDown' ? { text: ' ' } : {}) });
    await sleep(50);
    assert.equal((await faqState())[1][0], 'true', 'Space');
    assert.equal(await js("document.querySelector('.faq__question').getAttribute('aria-controls') === document.querySelector('.faq__answer').id"), true);
  });

  await check('FAQs links: OpenSea and Discord open safely in a new tab; Club Calendar and Official Links open without a reload', async () => {
    await go(FAQ);
    await openFaq('How can I get an Imp?'); await openFaq('How do I join the community?'); await openFaq('How do I know a link is official?');
    const links = await js("Object.fromEntries([...document.querySelectorAll('.faq__link')].map(a=>[a.firstChild.textContent,[a.getAttribute('href'),a.target,a.rel]]))");
    assert.deepEqual(links, {
      OpenSea: ['https://opensea.io/collection/implingz', '_blank', 'noopener noreferrer'],
      Discord: ['https://discord.gg/KgAPCevjtV', '_blank', 'noopener noreferrer'],
      'Club Calendar': ['/community/club-calendar', '', ''],
      'Official Links': ['/info/official-links', '', ''],
    });
    assert.deepEqual([LINKS.collection, LINKS.discord], [links.OpenSea[0], links.Discord[0]]);
    for (const [text, path] of [['Club Calendar', '/community/club-calendar'], ['Official Links', '/info/official-links']]) {
      await go(FAQ); await js('window.__noReload = true');
      await openFaq(text === 'Club Calendar' ? 'How do I join the community?' : 'How do I know a link is official?');
      await js(`[...document.querySelectorAll('.faq__link')].find(a=>a.textContent===${JSON.stringify(text)}).click()`); await sleep(300);
      assert.equal(await js('location.pathname'), path);
      assert.equal(await js('window.__noReload'), true, `${text} reloaded the page`);
    }
  });

  for (const [w, h, mobile] of [[320, 700, true], [390, 844, true], [820, 1180, true], [1440, 900, false], [3440, 1440, false]]) {
    await check(`FAQs at ${w}px: every answer open, nothing scrolls sideways, column centred`, async () => {
      await size(w, h, mobile); await go(FAQ);
      await js("document.querySelectorAll('.faq__question').forEach(b=>b.click())");
      const r = await js(`(()=>{const g=document.querySelector('.faq-group').getBoundingClientRect(),cw=document.documentElement.clientWidth;
        return {sw:document.documentElement.scrollWidth,cw,iw:innerWidth,left:g.left,right:cw-g.right,w:g.width}})()`);
      assert.ok(r.sw <= r.cw && r.iw === r.cw, `scrolls sideways (${r.sw})`);
      assert.ok(Math.abs(r.left - r.right) < 1, `not centred (${r.left} vs ${r.right})`);
      assert.ok(r.w <= 800.5);
    });
  }
  await size(1440, 900);

  await check('FAQs follow the settings: light theme, high contrast, text size, easy font, spacing, reduced motion', async () => {
    await go(FAQ);
    const look = async () => (await sleep(400), js(`(()=>{const f=document.querySelector('.faq'),b=f.querySelector('.faq__question');
      return {card:getComputedStyle(f).backgroundColor,text:getComputedStyle(b).color,edge:getComputedStyle(f).boxShadow,size:getComputedStyle(b).fontSize,
      font:getComputedStyle(document.querySelector('.faq-group__title')).fontFamily,turn:getComputedStyle(b.querySelector('.faq__arrow')).transitionDuration}})()`)); // 400ms: colours fade
    let r = await look();
    assert.deepEqual([r.card, r.text, r.size], ['rgb(42, 42, 42)', 'rgb(244, 244, 245)', '17px']);
    await js("ClubSettings.set('theme','light')"); r = await look();
    assert.deepEqual([r.card, r.text], ['rgb(236, 236, 239)', 'rgb(24, 24, 27)']);
    await js("ClubSettings.set('contrast','on')"); r = await look();
    assert.match(r.edge, /rgb\(0, 0, 0\)/);
    await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('easyFont','on');ClubSettings.set('motion','reduce')"); r = await look();
    assert.equal(r.size, '23.375px'); assert.match(r.font, /^Verdana/); assert.equal(r.turn, '0s');
    for (const w of [320, 390]) {
      await js("ClubSettings.set('spacing','roomy')");
      await size(w, 800, true); await go(FAQ);
      await js("document.querySelectorAll('.faq__question').forEach(b=>b.click())");
      assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth && innerWidth === document.documentElement.clientWidth'), `${w}px scrolls sideways with big text`);
    }
    await js('ClubSettings.reset()'); await size(1440, 900);
  });

  console.log('Official Links');
  const OL = '/info/official-links';
  const leavingOpen = () => js("document.querySelector('.leaving').open");
  const clickTile = name => js(`[...document.querySelectorAll('.link-tile')].find(b=>b.textContent===${JSON.stringify(name)}).click()`);
  const focusTile = name => js(`[...document.querySelectorAll('.link-tile')].find(b=>b.textContent===${JSON.stringify(name)}).focus()`);
  const focusedTile = () => js("document.activeElement.classList.contains('link-tile') ? document.activeElement.textContent : document.activeElement.tagName");
  await size(1440, 900);

  await check('Official Links: title, intro, Discord, OpenSea and X logos side by side, same size, centred, from our own site', async () => {
    await go(OL);
    assert.equal(await js('document.title'), 'Official Links | Club Impz');
    assert.equal(await js("document.querySelector('h1').textContent"), 'Official Links');
    assert.equal(await js("document.querySelector('.links-page__intro').textContent"), 'These are the only official Club Impz links. Select a logo to visit.');
    const r = await js(`(()=>{const tiles=[...document.querySelectorAll('.link-tile')];return tiles.map(t=>{const sq=t.querySelector('.link-tile__square'),img=[...t.querySelectorAll('img')].find(i=>i.checkVisibility()),b=sq.getBoundingClientRect(),i=img.getBoundingClientRect(),cs=getComputedStyle(sq);
      return {name:t.querySelector('.link-tile__name').textContent,src:img.src,loaded:img.complete&&img.naturalWidth>0,w:b.width,h:b.height,top:Math.round(b.top),left:b.left,right:b.right,
        radius:cs.borderRadius,border:cs.borderTopWidth+' '+cs.borderTopStyle,fit:getComputedStyle(img).objectFit,
        gaps:[i.left-b.left,b.right-i.right,i.top-b.top,b.bottom-i.bottom].map(Math.round),nameBelow:t.querySelector('.link-tile__name').getBoundingClientRect().top>=b.bottom}})})()`);
    assert.deepEqual(r.map(t => t.name), ['Discord', 'OpenSea', 'X']);
    assert.ok(r[2].src.includes('x-logo-white'), 'X should be white on the dark theme');
    for (const t of r) {
      assert.ok(t.loaded, `${t.name} logo did not load`);
      assert.ok(t.src.startsWith(BASE + '/assets/') && t.src.endsWith('.svg'), `${t.name} logo not served from our site: ${t.src}`);
      assert.deepEqual([t.w, t.h, t.radius, t.border, t.fit], [140, 140, '5px', '1px solid', 'contain']);
      assert.ok(t.gaps[0] === t.gaps[1] && t.gaps[2] === t.gaps[3], `${t.name} logo not centred ${t.gaps}`);
      assert.ok(t.nameBelow, `${t.name} name not under the square`);
    }
    assert.ok(r.every(t => t.top === r[0].top), 'not side by side');
    const cw = await js('document.documentElement.clientWidth');
    assert.ok(Math.abs(r[0].left - (cw - r[2].right)) < 1, 'not centred');
    assert.deepEqual(await js('window.__csp'), []);
  });

  await check('Official Links pop-up: right name and full address for each logo; Continue opens it in a new tab and closes', async () => {
    // Catch the new-tab link instead of really leaving (no outside sites are visited by these checks).
    await js("window.__opened=null;document.addEventListener('click',e=>{const a=e.target.closest('a[target=_blank]');if(a){window.__opened=[a.href,a.target,a.rel];e.preventDefault()}},true)");
    for (const [name, href] of [['Discord', 'https://discord.gg/KgAPCevjtV'], ['OpenSea', 'https://opensea.io/collection/implingz'], ['X', 'https://x.com/StudioImpz']]) {
      await focusTile(name); await clickTile(name); await sleep(300);
      assert.ok(await leavingOpen(), `${name} did not open the pop-up`);
      const p = await js("(()=>{const d=document.querySelector('.leaving');return {title:d.querySelector('h2').textContent,text:d.querySelector('.leaving__text').textContent,addr:d.querySelector('.leaving__address').textContent,buttons:[...d.querySelectorAll('button, a')].map(b=>b.firstChild.textContent)}})()");
      assert.deepEqual(p, { title: 'Leaving Club Impz', text: `This link will take you to ${name}. Do you want to continue?`, addr: href, buttons: ['Cancel', 'Continue'] });
      assert.equal(await js("getComputedStyle(document.querySelector('.leaving__address')).fontSize"), '14px');
      assert.ok(await js("document.querySelector('.leaving').contains(document.activeElement)"), 'focus not in the pop-up');
      await js("[...document.querySelectorAll('.leaving a')].find(a=>a.textContent.startsWith('Continue')).click()"); await sleep(200);
      assert.deepEqual(await js('window.__opened'), [href, '_blank', 'noopener noreferrer']);
      assert.equal(await leavingOpen(), false, 'Continue left the pop-up open');
      assert.equal(await focusedTile(), name, 'focus not back on the logo');
    }
    assert.equal(await js('location.pathname'), OL, 'left the page');
  });

  await check('Official Links pop-up: Cancel, Escape and a click outside close it; focus returns to the logo', async () => {
    await go(OL);
    await focusTile('Discord'); await key('Enter', 'Enter', 13); await sleep(300);
    assert.ok(await leavingOpen(), 'Enter did not open it');
    assert.equal(await js('document.activeElement.textContent'), 'Cancel', 'Cancel should get focus first');
    await key('Enter', 'Enter', 13); await sleep(200);
    assert.equal(await leavingOpen(), false, 'Cancel');
    assert.equal(await focusedTile(), 'Discord');
    await focusTile('OpenSea'); await key('Enter', 'Enter', 13); await sleep(300);
    await key('Escape', 'Escape', 27); await sleep(200);
    assert.equal(await leavingOpen(), false, 'Escape');
    assert.equal(await focusedTile(), 'OpenSea');
    await focusTile('OpenSea'); await clickTile('OpenSea'); await sleep(300);
    await clickAt(20, 600); await sleep(200);
    assert.equal(await leavingOpen(), false, 'outside click');
    assert.equal(await focusedTile(), 'OpenSea');
  });

  for (const [w, h, mobile, square] of [[320, 700, true, 110], [390, 844, true, 110], [820, 1180, true, 140], [1440, 900, false, 140], [3440, 1440, false, 140]]) {
    await check(`Official Links at ${w}px: ${square}px squares, ${w < 500 ? 'X centred on a second row' : 'side by side'}, no sideways scrolling, pop-up fits`, async () => {
      await size(w, h, mobile); await go(OL);
      const r = await js("(()=>{const s=[...document.querySelectorAll('.link-tile__square')].map(e=>e.getBoundingClientRect());return {sizes:s.map(b=>[b.width,b.height]),tops:s.map(b=>Math.round(b.top)),mids:s.map(b=>b.left+b.width/2),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,iw:innerWidth}})()");
      assert.deepEqual(r.sizes, [[square, square], [square, square], [square, square]]);
      assert.equal(r.tops[0], r.tops[1], 'Discord and OpenSea not side by side');
      if (w < 500) {
        assert.ok(r.tops[2] > r.tops[0], 'X should wrap to a second row');
        assert.ok(Math.abs(r.mids[2] - r.cw / 2) < 1, 'X not centred');
      } else assert.equal(r.tops[2], r.tops[0], 'X not on the same row');
      assert.ok(r.sw <= r.cw && r.iw === r.cw, `scrolls sideways (${r.sw})`);
      await clickTile('OpenSea'); await sleep(300);
      assert.ok(await js("(()=>{const b=document.querySelector('.leaving').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth})()"), 'pop-up too wide');
      await key('Escape', 'Escape', 27); await sleep(100);
    });
  }
  await size(1440, 900);

  await check('Official Links follow the settings; logos stay clear in every theme', async () => {
    await go(OL);
    const look = async () => (await sleep(400), js(`(()=>{const sq=document.querySelector('.link-tile__square'),cs=getComputedStyle(sq);
      return {bg:cs.backgroundColor,border:cs.borderTopColor,name:getComputedStyle(document.querySelector('.link-tile__name')).color,size:getComputedStyle(document.querySelector('.link-tile__name')).fontSize,
      logos:[...document.querySelectorAll('.link-tile img')].filter(i=>i.checkVisibility()).map(i=>i.naturalWidth>0&&getComputedStyle(i).opacity==='1'&&getComputedStyle(i).filter==='none'),
      x:[...document.querySelectorAll('.link-tile img')].find(i=>i.checkVisibility()&&i.src.includes('x-logo')).src}})()`)); // 400ms: colours fade
    const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const report = [];
    for (const [theme, contrast] of [['dark', 'off'], ['light', 'off'], ['dark', 'on'], ['light', 'on']]) {
      await js(`ClubSettings.reset();ClubSettings.set('theme','${theme}');ClubSettings.set('contrast','${contrast}')`);
      const r = await look();
      assert.deepEqual(r.logos, [true, true, true], `${theme}/${contrast} logo faded, hidden or doubled`);
      const xColour = r.x.includes('x-logo-white') ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)';
      assert.ok(ratio(xColour, r.bg) >= 3, `${theme}/${contrast} X logo only ${ratio(xColour, r.bg).toFixed(2)}:1`);
      // The logos' main colours (Discord blurple, OpenSea blue) against the square: at least 3:1 for graphics.
      const logo = Math.min(ratio('rgb(88, 101, 242)', r.bg), ratio('rgb(0, 134, 255)', r.bg));
      report.push(`${theme}${contrast === 'on' ? '+HC' : ''} logos ${logo.toFixed(2)}:1, X ${ratio(xColour, r.bg).toFixed(2)}:1, name ${ratio(r.name, r.bg).toFixed(2)}:1`);
      assert.ok(logo >= 3, `${theme}/${contrast} logos only ${logo.toFixed(2)}:1`);
      assert.ok(ratio(r.name, await js("getComputedStyle(document.body).backgroundColor")) >= 4.5, 'name hard to read');
      if (contrast === 'on') assert.ok(ratio(r.border, r.bg) >= 3, 'square edge hard to see');
    }
    report.forEach(line => console.log(`       ${line}`));
    await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('motion','reduce');ClubSettings.set('spacing','roomy')");
    assert.equal((await look()).size, '19.25px');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...(await js("(()=>{const b=document.querySelector('.link-tile__square').getBoundingClientRect();return {x:b.x+70,y:b.y+70}})()")) });
    await sleep(300);
    assert.equal(await js("getComputedStyle(document.querySelector('.link-tile__square')).translate"), 'none', 'hover moves with reduced motion');
    await size(320, 700, true); await go(OL);
    assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), '320px scrolls sideways with big text');
    await js('ClubSettings.reset()'); await size(1440, 900);
  });
  console.log('Meet the Team');
  const TEAM_PAGE = '/info/meet-the-team';
  const teamCards = () => js(`[...document.querySelectorAll('.team-card')].map(c=>{const img=c.querySelector('.team-card__picture');return {
    name:c.querySelector('.team-card__name').textContent,role:c.querySelector('.team-card__role').textContent,heading:c.querySelector('h2').textContent,
    label:c.querySelector('.team-card__label').textContent,intro:c.querySelector('.team-card__intro').textContent,alt:img.alt,src:img.src,
    loaded:img.complete&&img.naturalWidth===640&&img.naturalHeight===640,x:!!c.querySelector('.team-card__x, a[href*="x.com"]')}})`);

  await check('Meet the Team: title, intro, three people in order with their roles, introductions and headings', async () => {
    await size(1440, 900); await go(TEAM_PAGE); await sleep(300);
    assert.equal(await js('document.title'), 'Meet the Team | Club Impz');
    assert.deepEqual(await js("[...document.querySelectorAll('h1')].map(h=>h.textContent)"), ['Meet the Team']);
    assert.equal(await js("document.querySelector('.team-page__intro').textContent"), 'The people behind Club Impz.');
    const r = await teamCards();
    assert.deepEqual(r.map(c => [c.name, c.role, c.heading, c.alt]), [
      ['J00BA', 'Project Founder', 'Meet J00BA', "J00BA's imp"],
      ['jonnyD', 'Community Manager', 'Meet jonnyD', "jonnyD's imp"],
      ['CHA', 'Modelling', 'Meet CHA', "CHA's imp"],
    ]);
    assert.deepEqual(r.map(c => c.intro), [
      'J00BA founded Club Impz and leads the project, setting its direction and deciding what comes next.',
      'jonnyD looks after the Club Impz community, welcoming new members and keeping everyone connected.',
      'CHA handles the modelling for Club Impz, helping bring the imps to life.',
    ]);
    assert.ok(r.every(c => c.label === 'Team Club Impz'));
    assert.equal(await js("getComputedStyle(document.querySelector('.team-card__name')).textTransform"), 'none', 'names must not be forced to capitals');
    assert.deepEqual(await js('window.__csp'), []);
  });

  await check('Meet the Team: all three pictures load from our own site, 640 x 640, kept sharp', async () => {
    const r = await teamCards();
    for (const c of r) {
      assert.ok(c.loaded, `${c.name} picture did not load at 640 x 640`);
      assert.ok(c.src.startsWith(BASE + '/assets/') && c.src.endsWith('.png'), `${c.name} picture not from our site: ${c.src}`);
    }
    assert.ok(await js("[...document.querySelectorAll('.team-card__picture')].every(i=>getComputedStyle(i).imageRendering==='pixelated'&&getComputedStyle(i).filter==='none'&&i.getBoundingClientRect().width===256)"));
  });

  await check('Meet the Team: no X button when nobody has a username', async () => {
    assert.ok((await teamCards()).every(c => !c.x), 'an X button appeared without a username');
  });

  await check('Meet the Team on a computer: one wide card per person, picture side 300px, about 28px apart', async () => {
    const r = await js(`(()=>{const cards=[...document.querySelectorAll('.team-card')].map(c=>c.getBoundingClientRect());const side=document.querySelector('.team-card__person').getBoundingClientRect(),about=document.querySelector('.team-card__about').getBoundingClientRect();
      return {lefts:cards.map(b=>Math.round(b.left)),widths:cards.map(b=>Math.round(b.width)),gaps:cards.slice(1).map((b,i)=>Math.round(b.top-cards[i].bottom)),side:Math.round(side.width),beside:about.left>=side.right-1&&Math.abs(about.top-side.top)<1,text:Math.round(document.querySelector('.team-card__intro').getBoundingClientRect().width)}})()`);
    assert.ok(new Set(r.lefts).size === 1 && r.widths.every(w => w >= 1000), `not one wide column: ${r.lefts} ${r.widths}`);
    assert.deepEqual(r.gaps, [28, 28]);
    assert.equal(r.side, 300);
    assert.ok(r.beside, 'the two parts are not side by side');
    assert.ok(r.text <= 640, `introduction lines ${r.text}px wide`);
  });

  for (const [w, h] of [[320, 700], [390, 844], [759, 1024]]) {
    await check(`Meet the Team at ${w}px: picture beside the name, introduction underneath, nothing overlaps or scrolls sideways`, async () => {
      await size(w, h, true); await go(TEAM_PAGE); await sleep(300);
      const r = await js(`(()=>{const c=document.querySelector('.team-card'),img=c.querySelector('.team-card__picture').getBoundingClientRect(),name=c.querySelector('.team-card__name').getBoundingClientRect(),intro=c.querySelector('.team-card__intro').getBoundingClientRect(),card=c.getBoundingClientRect();
        return {img:Math.round(img.width),beside:name.left>=img.right&&name.top<img.bottom,under:intro.top>=img.bottom,inside:[img,name,intro].every(b=>b.left>=card.left&&b.right<=card.right+0.5),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}})()`);
      assert.equal(r.img, 128);
      assert.ok(r.beside, 'name not beside the picture');
      assert.ok(r.under, 'introduction not underneath');
      assert.ok(r.inside, 'something sticks out of the card');
      assert.ok(r.sw <= r.cw, `scrolls sideways (${r.sw})`);
    });
  }

  await check('Meet the Team follows the settings: themes, see-through, big text, easy font, roomy spacing, no sideways scrolling', async () => { try {
    const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    await size(1440, 900); await go(TEAM_PAGE);
    for (const [theme, contrast] of [['dark', 'off'], ['light', 'off'], ['dark', 'on'], ['light', 'on']]) {
      await js(`ClubSettings.reset();ClubSettings.set('theme','${theme}');ClubSettings.set('contrast','${contrast}')`); await sleep(400);
      const r = await js(`(()=>{const c=document.querySelector('.team-card'),s=getComputedStyle(c);return {bg:s.backgroundColor,text:getComputedStyle(c.querySelector('.team-card__intro')).color,muted:getComputedStyle(c.querySelector('.team-card__role')).color,glow:getComputedStyle(c.querySelector('.team-card__about')).backgroundImage,edge:s.boxShadow}})()`);
      assert.ok(ratio(r.text, r.bg) >= 4.5 && ratio(r.muted, r.bg) >= 4.5, `${theme}/${contrast} text hard to read`);
      if (contrast === 'on') {
        assert.doesNotMatch(r.glow, /rgba?\((?!0, 0, 0, 0\))[^)]*\d\)/, 'glow still shows in high contrast');
        assert.match(r.edge, /rgb\((255, 255, 255|0, 0, 0)\)/, 'no card edge in high contrast');
      }
    }
    await js("ClubSettings.reset();ClubSettings.set('transparency','reduce')"); await sleep(300);
    assert.match(await js("getComputedStyle(document.querySelector('.team-card__about')).backgroundImage"), /rgba\(\d+, \d+, \d+, 0\)/, 'glow still shows with see-through effects reduced');
    await js("ClubSettings.reset();ClubSettings.set('easyFont','on')"); await sleep(200);
    assert.match(await js("getComputedStyle(document.querySelector('.team-card__heading')).fontFamily"), /Verdana/);
    for (const w of [320, 390, 1440]) {
      await size(w, 800, w < 600); await go(TEAM_PAGE);
      await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('spacing','roomy');ClubSettings.set('motion','reduce')"); await sleep(300);
      const r = await js(`(()=>{const out=[...document.querySelectorAll('.team-card *')].filter(e=>{const b=e.getBoundingClientRect(),c=e.closest('.team-card').getBoundingClientRect();return b.width&&(b.left<c.left-0.5||b.right>c.right+0.5)}).map(e=>e.className);return {out,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}})()`);
      assert.deepEqual(r.out, [], `cut off at ${w}px with big text: ${r.out}`);
      assert.ok(r.sw <= r.cw, `${w}px scrolls sideways with big text`);
    }
  } finally { await js('ClubSettings.reset()'); await size(1440, 900); } }); // reset even when a check fails, so later pages start clean

  console.log('Members page (made-up members, nothing sent to Supabase)');
  const MEMBERS = {
    count: 5, synced_at: '2026-12-26T06:00:00Z',
    members: [
      { username: 'TopImp', picture: 7, address: '0x71c7…8976f', country: 'GB', joined: '2025-01-05', total: 1204, t1: 900, t2: 250, t3: 54, place: 1 },
      { username: 'A_very_long_name_20c', country: 'GS', joined: '2026-06-01', total: 12, t1: 12, t2: 0, t3: 0, place: 2 },
      { username: 'emptywallet', country: null, joined: '2026-12-20', total: 0, t1: 0, t2: 0, t3: 0, place: 3 },
      { username: 'nowallet', country: 'PH', joined: '2026-12-23', total: null, t1: null, t2: null, t3: null, place: 4 },
    ],
  };
  const MORE = { ...MEMBERS, members: [MEMBERS.members[3], { ...MEMBERS.members[3], username: 'lastone', place: 5 }] }; // one repeat
  let answer = body => (body.offset ? MORE : MEMBERS);
  listeners.push(async m => {
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params;
    const reply = request.method === 'OPTIONS' ? {} : answer(JSON.parse(request.postData));
    await send('Fetch.fulfillRequest', {
      requestId, responseCode: reply ? 200 : 500, body: Buffer.from(JSON.stringify(reply ?? {})).toString('base64'),
      responseHeaders: [['Content-Type', 'application/json'], ['Access-Control-Allow-Origin', BASE],
        ['Access-Control-Allow-Headers', 'authorization, apikey, x-client-info, content-type'], ['Access-Control-Allow-Methods', 'POST']]
        .map(([name, value]) => ({ name, value })),
    });
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/functions/v1/members' }] });
  const cells = row => js(`[...document.querySelectorAll('.members__row')[${row}].cells].map(c=>c.textContent.trim())`);
  await check('columns in the asked order, with each member’s details', async () => {
    await size(1440); await go('/community/members'); await sleep(300);
    assert.deepEqual(await js("[...document.querySelectorAll('.members__table thead th')].map(h=>h.textContent)"),
      ['Profile', 'Username', 'Address', 'Region', 'Account Age', 'Total Impz', 'T1 Total', 'T2 Total', 'T3 Total']);
    const top = await cells(0);
    assert.equal(top[1], 'TopImp'); assert.equal(top[2], '0x71c7…8976f'); assert.equal(top[3], 'United Kingdom'); assert.match(top[4], /year/);
    assert.deepEqual(top.slice(5), ['1,204', '900', '250', '54']);
    assert.equal((await cells(1))[2], '–No wallet shown', 'no address must show a dash (and say why to screen readers)');
  });
  await check("a member's chosen Imp shows as their profile picture, sharp and from this site; the rest show their first letter", async () => {
    await sleep(300);
    const pics = await js("[...document.querySelectorAll('.members__pic')].map(c=>{const i=c.querySelector('img');return i?[new URL(i.src).pathname,i.complete&&i.naturalWidth===64,getComputedStyle(i).imageRendering,i.alt]:c.querySelector('.members__avatar').textContent})");
    assert.deepEqual(pics, [['/imps/7.png', true, 'pixelated', ''], 'A', 'E', 'N']);
  });
  await check('medals only for members who hold Impz; no wallet is not shown as 0', async () => {
    assert.deepEqual(await js("[...document.querySelectorAll('.members__row')].map(r=>r.dataset.place??null)"), ['1', '2', null, null]);
    assert.equal((await cells(2))[5], '0');
    assert.match((await cells(3))[5], /No wallet linked/);
  });
  await check('Show more adds the next members without repeats, then goes away', async () => {
    await js("document.querySelector('.members__button').click()"); await sleep(300);
    assert.deepEqual(await js("[...document.querySelectorAll('.members__name')].map(n=>n.textContent)"),
      ['TopImp', 'A_very_long_name_20c', 'emptywallet', 'nowallet', 'lastone']);
    assert.equal(await js("!!document.querySelector('.members__button')"), false);
  });
  await check('members fit every width without sideways scrolling', async () => {
    for (const width of [320, 390, 768, 861, 1024, 2560]) {
      await size(width, 900, width < 800); await sleep(80);
      assert.ok(await js("document.documentElement.scrollWidth <= innerWidth && document.querySelector('.members__table').scrollWidth <= document.querySelector('.members__frame').clientWidth"), `${width}px`);
    }
    await size(1440);
  });
  await check('a failure says so and Try again works', async () => {
    answer = () => null;
    await go('/community/members'); await sleep(300);
    assert.match(await js("document.querySelector('.members__status').textContent"), /could not load/);
    answer = () => MEMBERS;
    await js("document.querySelector('.members__button').click()"); await sleep(300);
    assert.equal(await js("document.querySelectorAll('.members__row').length"), 4);
  });
  await check('members follow the settings: tier numbers readable in every theme, big text scales and fits', async () => {
    await size(1440); await go('/community/members'); await sleep(300);
    const look = () => js(`(()=>{const rgb=c=>c.match(/[\\d.]+/g).slice(0,3).map(Number);
      const lum=c=>{const [r,g,b]=rgb(c).map(x=>{x/=255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4});return 0.2126*r+0.7152*g+0.0722*b};
      const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return +((x+0.05)/(y+0.05)).toFixed(2)};
      const row=getComputedStyle(document.querySelector('.members__table')).backgroundColor;
      return {row, ...Object.fromEntries(['total','t1','t2','t3'].map(k=>[k,ratio(getComputedStyle(document.querySelector('.members__count--'+k)).color,row)])),
        name:parseFloat(getComputedStyle(document.querySelector('.members__name')).fontSize)}})()`);
    const rows = {};
    for (const [theme, contrast] of [['dark', 'off'], ['light', 'off'], ['dark', 'on'], ['light', 'on']]) {
      await js(`ClubSettings.reset();ClubSettings.set('theme','${theme}');ClubSettings.set('contrast','${contrast}')`); await sleep(400);
      const { row, name, ...ratios } = await look(); rows[theme + contrast] = row;
      for (const [k, v] of Object.entries(ratios)) assert.ok(v >= 4.5, `${theme}/${contrast} ${k} ${v}`);
    }
    assert.equal(new Set(Object.values(rows)).size, 3, 'table background does not change with the theme'); // both high contrast lights are white
    await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge');ClubSettings.set('spacing','roomy')"); await sleep(100);
    assert.equal((await look()).name, 17 * 1.375, 'names ignore the text size setting');
    for (const width of [320, 390, 1024]) {
      await size(width, 900, width < 800); await sleep(80);
      assert.ok(await js("document.documentElement.scrollWidth <= innerWidth"), `${width}px scrolls sideways with big text`);
    }
    await js('ClubSettings.reset()'); await size(1440);
  });
  await send('Fetch.disable');

  console.log('3D Models page');
  const viewer = async () => { // waits until the 3D model is on screen
    for (let i = 0; i < 100; i++) {
      const state = await js("document.querySelector('.model-viewer')?.dataset.status");
      if (state && state !== 'loading') { assert.equal(state, 'ready'); break; }
      await sleep(100);
    }
    return js("document.querySelector('.model-viewer[data-status=ready] canvas').getAttribute('aria-label')");
  };
  const search = async text => {
    await js("document.querySelector('#imp-number').focus();document.querySelector('#imp-number').select()");
    if (text) await send('Input.insertText', { text }); else await key('Backspace', 'Backspace', 8);
    await sleep(100);
  };
  const greenBox = "[...document.querySelectorAll('.models__trait')].find(l=>l.textContent.startsWith('Green')).querySelector('input')";
  await check('all traits are listed and only the Green body can be ticked', async () => {
    await size(1440); await go('/tools/3d-models');
    assert.match(await viewer(), /Green Imp/);
    assert.equal(await js("document.querySelectorAll('.models__trait').length"), Object.values(TRAITS).flat().length);
    assert.deepEqual(await js("[...document.querySelectorAll('.models__trait input:enabled')].map(i=>i.nextSibling.textContent)"), ['Green']);
    for (const [group, traits] of Object.entries(TRAITS)) assert.equal(traits.reduce((sum, t) => sum + t[1], 0), 2222, group);
  });
  if (NUMBER_SEARCH_ON) {
    await check('number search: 2 shows the other Imp, 1 the green one, 3 nothing; letters are ignored', async () => {
      await search('2'); assert.match(await viewer(), /flaming orange cap/);
      await search('1'); assert.match(await viewer(), /Green Imp/);
      await search('3'); assert.match(await js("document.querySelector('.models__empty').textContent"), /No 3D model/);
      await search('abc'); assert.equal(await js("document.querySelector('#imp-number').value"), '');
    });
    await check('the Green filter works with the search, and Clear all resets both', async () => {
      await search('2'); await js(`${greenBox}.click()`); await sleep(100);
      assert.ok(await js("!!document.querySelector('.models__empty')"), 'pink Imp shown under Green');
      await search(''); assert.match(await viewer(), /Green Imp/);
      await js("document.querySelector('.models__clear').click()"); await sleep(100);
      assert.equal(await js(`${greenBox}.checked`), false);
      assert.equal(await js("!!document.querySelector('.models__clear')"), false);
    });
  } else {
    await check('number search is switched off', async () => {
      assert.equal(await js("document.querySelector('#imp-number').disabled"), true);
    });
  }
  await check('3D models load with no security errors, and fit every width', async () => {
    await viewer();
    assert.deepEqual(await js('window.__csp'), []);
    for (const width of [320, 390, 761, 1024, 2560]) {
      await size(width, 900, width < 800); await sleep(100);
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `${width}px scrolls sideways`);
      const [box, canvas] = await js("['.models__stage','.models__stage canvas'].map(s=>document.querySelector(s).getBoundingClientRect().width)");
      assert.ok(Math.abs(box - canvas) <= 3, `${width}px: canvas ${canvas} in box ${box}`);
    }
    await size(1440);
  });

  await check('3D Models follow the settings: themes, text size, roomy spacing and Reduce motion', async () => { try {
    const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    await size(1440); await go('/tools/3d-models'); await viewer();
    for (const [theme, contrast] of [['dark', 'off'], ['light', 'off'], ['dark', 'on'], ['light', 'on']]) {
      await js(`ClubSettings.reset();ClubSettings.set('theme','${theme}');ClubSettings.set('contrast','${contrast}')`); await sleep(300);
      const r = await js("(()=>{const bg=getComputedStyle(document.body).backgroundColor,c=s=>getComputedStyle(document.querySelector(s)).color;return {bg,h1:c('.models h1'),count:c('.models__count'),trait:c('.models__trait:has(input:enabled)')}})()");
      for (const k of ['h1', 'count', 'trait']) assert.ok(ratio(r[k], r.bg) >= 4.5, `${theme}/${contrast} ${k} hard to read`);
    }
    await js("ClubSettings.reset();ClubSettings.set('textSize','xlarge')"); await sleep(200);
    assert.equal(await js("getComputedStyle(document.querySelector('.models h1')).fontSize"), `${1.625 * 16 * 1.375}px`, 'text size setting ignored');
    await js("ClubSettings.set('spacing','roomy')");
    for (const width of [320, 390, 1024]) {
      await size(width, 900, width < 800); await sleep(150);
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `${width}px scrolls sideways with big text`);
    }
    await size(1440); await js('ClubSettings.reset()'); await go('/tools/3d-models'); await viewer();
    const spinText = () => js("document.querySelector('.model-viewer__spin').textContent");
    assert.equal(await spinText(), 'Stop spin', 'should spin by default');
    await js("ClubSettings.set('motion','reduce')"); await sleep(200);
    assert.equal(await spinText(), 'Spin', 'Reduce motion did not stop the spin');
    await go('/tools/3d-models'); await viewer();
    assert.equal(await spinText(), 'Spin', 'spins on load with Reduce motion on');
  } finally { await js('ClubSettings.reset()'); await size(1440); } });

  console.log('Touch, keyboard, reduced motion');
  await check('touch: tap opens, tap a link navigates, tap outside closes', async () => {
    await size(390, 844, true);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await go('/');
    const tap = async sel => {
      const [x, y] = await js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await tap('.card-nav__menu'); await settle(); assert.ok(await isOpen());
    await tap('a[href="/community/members"]'); await settle();
    assert.equal(await js('location.pathname'), '/community/members');
    assert.equal(await isOpen(), false);
    await tap('.card-nav__menu'); await settle(); assert.ok(await isOpen());
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 830 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(); assert.equal(await isOpen(), false);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  await check('keyboard: Enter opens, Tab reaches links, Enter follows one', async () => {
    await size(1440); await go('/');
    await js("document.querySelector('.card-nav__menu').focus()");
    await key('Enter', 'Enter', 13); await settle(); assert.ok(await isOpen());
    for (let i = 0; i < 2; i++) await key('Tab', 'Tab', 9); // profile button, then the first menu link
    assert.equal(await js("document.activeElement.getAttribute('href')"), '/info/meet-the-team');
    await key('Enter', 'Enter', 13); await settle();
    assert.equal(await js('location.pathname'), '/info/meet-the-team');
  });
  await check('reduced motion: menu opens fully on the next frame', async () => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await go('/');
    await clickEl('.card-nav__menu'); await sleep(80);
    const panel = (await metrics()).panel;
    await sleep(800);
    assert.equal((await metrics()).panel, panel);
    assert.ok(panel > 200);
  });
  await check('no CSP violations or script errors anywhere in the run', async () => {
    assert.deepEqual(await js('window.__csp'), []);
    assert.deepEqual(errors, []);
  });
} finally {
  if (errors.length) console.log('Script errors:', errors.slice(0, 3));
  ws.close(); chrome.kill(); preview.kill();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
