// Browser check for the built site, run with the strict production headers.
// Run: npm test   (builds, starts a local preview, drives headless Chrome, no extra packages)
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { PREVIEW_HEADERS } from '../vite.config.js';
import { PAGES } from '../src/siteMap.js';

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
  `--user-data-dir=${process.env.TMPDIR || '/tmp'}/club-impz-check`, '--no-first-run', 'about:blank'],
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
// Logo: centred, not touching the gradient line, the Menu button or the avatar.
const logoBox = () => js(`(()=>{const r=e=>document.querySelector(e).getBoundingClientRect();
  const img=r('.card-nav__logo img'),bar=r('.card-nav__bar'),menu=r('.card-nav__menu'),av=r('.card-nav__avatar');
  return {img:{l:img.left,r:img.right,t:img.top,b:img.bottom,w:img.width,h:img.height},bar:{l:bar.left,r:bar.right,t:bar.top,b:bar.bottom,h:bar.height},
  leftR:menu.right,avL:av.left,nat:document.querySelector('.card-nav__logo img').naturalWidth,alt:document.querySelector('.card-nav__logo img').alt}})()`);
const checkLogo = (L, label) => {
  const centreX = (L.bar.l + L.bar.r) / 2, centreY = (L.bar.t + L.bar.b) / 2;
  assert.ok(L.nat > 0, `${label}: logo image did not load`);
  assert.equal(L.alt, 'Club Impz');
  assert.ok(Math.abs((L.img.l + L.img.r) / 2 - centreX) < 1, `${label}: not centred horizontally`);
  assert.ok(Math.abs((L.img.t + L.img.b) / 2 - centreY) < 1, `${label}: uneven space above/below`);
  assert.ok(L.img.b < L.bar.b - 1, `${label}: touches the gradient line`);
  assert.ok(L.img.l > L.leftR + 4, `${label}: touches the Menu button (${L.img.l} vs ${L.leftR})`);
  assert.ok(L.img.r < L.avL - 4, `${label}: touches the avatar (${L.img.r} vs ${L.avL})`);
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
  await check('closed navbar: measured px height, gradient line, logo centred at 80%, avatar 2% from edge', async () => {
    const m = await metrics();
    assert.ok(Math.abs(m.panel - 1440 * 0.055) < 0.6, `panel ${m.panel}`);
    assert.equal(m.bottomLine, '3px');
    assert.equal(m.image, 'linear-gradient(90deg, rgb(241, 47, 56), rgb(35, 86, 246))'); // brand gradient
    const [avatarRight, radius] = await js("[innerWidth-document.querySelector('.card-nav__avatar').getBoundingClientRect().right, getComputedStyle(document.querySelector('.card-nav__panel')).borderRadius]");
    assert.ok(Math.abs(avatarRight - 28.8) < 0.6, `${avatarRight}`);
    const L = await logoBox();
    checkLogo(L, '1440');
    assert.ok(Math.abs(L.img.h - 0.8 * L.bar.h) < 0.6, `logo ${L.img.h} vs 80% of ${L.bar.h}`);
    assert.equal(radius, '0px');
  });
  await check('closed menu links are not in the Tab order', async () => {
    await js('document.activeElement.blur()');
    const seen = [];
    for (let i = 0; i < 2; i++) { await key('Tab', 'Tab', 9); seen.push(await js("document.activeElement.className||document.activeElement.tagName")); }
    assert.ok(!seen.some(c => /card-nav__link/.test(c)), seen.join(', '));
    assert.deepEqual(seen.map(c => c.replace(' active', '')), ['card-nav__icon card-nav__menu', 'card-nav__logo']); // left to right: Menu, logo
  });
  await check('layout: Menu 2% from left, avatar 2% from right, both centred; no Home or Wallet button', async () => {
    const r = await js(`(()=>{const plain=x=>({left:x.left,right:x.right,top:x.top,width:x.width,height:x.height});const b=e=>plain(document.querySelector(e).getBoundingClientRect());
      const bar=b('.card-nav__bar'),a=b('.card-nav__avatar'),m=b('.card-nav__menu');const cy=x=>x.top+x.height/2;
      return {m,a,barCy:cy(bar),cys:[cy(m),cy(a)],labels:[...document.querySelectorAll('.card-nav__icon')].map(e=>e.getAttribute('aria-label')),
      svg:document.querySelector('.card-nav__menu svg').getBoundingClientRect().width,radius:getComputedStyle(document.querySelector('.card-nav__avatar')).borderRadius,
      extra:!!document.querySelector('[aria-label=Wallet], .wallet-popover, [aria-label=Home]')}})()`);
    assert.ok(Math.abs(r.m.left - 28.8) < 0.6, `menu left ${r.m.left}`);
    assert.ok(Math.abs(1440 - r.a.right - 28.8) < 0.6, `avatar right ${r.a.right}`);
    assert.deepEqual(r.labels, ['Menu']);
    assert.equal(r.extra, false, 'Home or Wallet button still present');
    assert.equal(r.radius, '4px');
    assert.ok(Math.abs(r.svg - 0.625 * r.m.width) < 0.5, `icon drawing ${r.svg} not 62.5% of button ${r.m.width}`);
    assert.ok(Math.abs(r.a.width - r.svg) < 0.5 && Math.abs(r.a.height - r.svg) < 0.5, `profile ${r.a.width} vs icon ${r.svg}`);
    r.cys.forEach(y => assert.ok(Math.abs(y - r.barCy) < 0.6, `not vertically centred ${y} vs ${r.barCy}`));
  });
  await check('card links start level under every title (no auto top margin)', async () => {
    await clickEl('.card-nav__menu'); await settle();
    const tops = await js("[...document.querySelectorAll('.card-nav__links')].map(u=>Math.round(u.getBoundingClientRect().top))");
    assert.equal(new Set(tops).size, 1, `tops ${tops}`);
    assert.deepEqual(await js("[...document.querySelectorAll('.card-nav__label')].map(l=>l.textContent)"), ['Information', 'Club Tools', 'The Community', 'Contact Us']);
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
  await check('home page: no card filled; only the logo is marked current', async () => {
    assert.equal(await js("document.querySelectorAll('.card-nav__card[data-current]').length"), 0);
    assert.deepEqual(await js("[...document.querySelectorAll('[aria-current=page]')].map(e=>e.classList[0])"), ['card-nav__logo']);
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
  for (const [w, h, cols] of [[320, 568, 1], [390, 844, 1], [820, 1180, 2], [1440, 900, 4], [3440, 1440, 4]]) {
    await check(`${w}px: ${cols} card column(s), navbar height re-measured, logo clear (menu closed + open)`, async () => {
      await size(w, h, w < 900);
      await go('/'); await sleep(300);
      const closedLogo = await logoBox();
      checkLogo(closedLogo, `${w} closed`);
      const taps = await js("[...document.querySelectorAll('.card-nav__icon, .card-nav__menu')].map(e=>Math.min(e.offsetWidth,e.offsetHeight))");
      assert.ok(taps.every(t => t >= 32), `tap sizes ${taps}`);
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
    await clickAt(400, 600); await sleep(150);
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
      ['/reset-password', 'Set New Password | Club Impz'], ['/terms', 'Terms (Draft) | Club Impz'], ['/privacy', 'Privacy Policy (Draft) | Club Impz']]) {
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
  await check('Terms and Privacy are clearly marked as drafts', async () => {
    for (const path of ['/terms', '/privacy']) {
      await go(path);
      assert.match(await js("document.querySelector('.draft-banner').textContent"), /^DRAFT/);
    }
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

  console.log('Members page (made-up members, nothing sent to Supabase)');
  const MEMBERS = {
    count: 5, synced_at: '2026-12-26T06:00:00Z',
    members: [
      { username: 'TopImp', country: 'GB', joined: '2025-01-05', total: 1204, t1: 900, t2: 250, t3: 54, place: 1 },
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
      ['Profile', 'Username', 'Region', 'Account Age', 'Total Impz', 'T1 Total', 'T2 Total', 'T3 Total']);
    const top = await cells(0);
    assert.equal(top[1], 'TopImp'); assert.equal(top[2], 'United Kingdom'); assert.match(top[3], /year/);
    assert.deepEqual(top.slice(4), ['1,204', '900', '250', '54']);
  });
  await check('medals only for members who hold Impz; no wallet is not shown as 0', async () => {
    assert.deepEqual(await js("[...document.querySelectorAll('.members__row')].map(r=>r.dataset.place??null)"), ['1', '2', null, null]);
    assert.equal((await cells(2))[4], '0');
    assert.match((await cells(3))[4], /No wallet linked/);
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
  await send('Fetch.disable');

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
    for (let i = 0; i < 3; i++) await key('Tab', 'Tab', 9); // logo, profile button, then the first menu link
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
