// Connect Wallet, clicked through in a real browser with made-up test wallets.
// Run: npm test  (after the build). Nothing reaches Supabase or any wallet company: the player's
// login, profile and the "wallet" server function are answered here, using the server's own
// message and signature rules (supabase/functions/wallet/rules.js). The test wallets announce
// themselves like installed MetaMask and Rabby and sign with throwaway keys made on each run.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { loadEnv } from 'vite';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { buildMessage, cleanAddress, isSignature, isUuid, signatureMatches } from '../supabase/functions/wallet/rules.js';
import { cleanImp } from '../supabase/functions/wallet/pictures.js';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 8092;
const BASE = `http://127.0.0.1:${PORT}`;
const { VITE_SUPABASE_URL: SUPABASE_URL } = loadEnv('production', process.cwd(), 'VITE_');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); }
  catch (e) {
    failures++; console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`);
    if (process.env.DEBUG) console.log('       PAGE:', await js("location.pathname+' | '+document.body.innerText.replace(/\\s+/g,' ').slice(0,400)+' | focus: '+document.activeElement?.outerHTML?.slice(0,200)").catch(e => e.message));
  }
};

// --- servers and a tiny Chrome remote control -------------------------------------
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0',
  `--user-data-dir=${process.env.TMPDIR || '/tmp'}/club-impz-wallet-check`, '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const quit = code => { chrome.kill(); preview.kill(); process.exit(code); };
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/\S+/); if (m) resolve(m[0]); });
  setTimeout(() => reject(new Error('Chrome did not start')), 2500);
});
let up = false;
for (let i = 0; i < 50 && !up; i++) { try { await fetch(BASE); up = true; } catch { await sleep(200); } }
if (!up) { console.log(`Test preview did not start on ${BASE}`); quit(1); }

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
  const callId = ++id;
  const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} timed out`)); }, 2500);
  pending.set(callId, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
  ws.send(JSON.stringify({ id: callId, method, params, sessionId: session }));
});
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
({ sessionId: session } = await send('Target.attachToTarget', { targetId, flatten: true }));
await send('Page.enable');
await send('Runtime.enable');
const js = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const errors = [];
listeners.push(m => { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
const size = (width, height = 900, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const waitFor = async (expr, what, ms = 8000) => {
  for (let t = 0; t < ms; t += 100) { if (await js(expr).catch(() => false)) return; await sleep(100); }
  throw new Error(`timed out waiting for ${what}`);
};
const go = async path => {
  await send('Page.navigate', { url: BASE + path });
  await waitFor("document.readyState==='complete' && !!document.querySelector('.card-nav')", 'the page');
  await sleep(300);
};
const key = async (k, code = k, keyCode = 0) => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: keyCode, ...(k === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
};
const click = sel => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
const clickText = text => js(`(()=>{const b=[...document.querySelectorAll('button, a')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&e.offsetParent!==null);if(!b)throw new Error('no button: '+${JSON.stringify(text)});b.click()})()`);

// --- made-up player, wallets and server ----------------------------------------------
const wallets = { a: privateKeyToAccount(generatePrivateKey()), b: privateKeyToAccount(generatePrivateKey()) };
const player = { id: crypto.randomUUID(), sessionId: crypto.randomUUID() };
const profile = { username: 'Wallet_Tester', age_group: '18_plus', country: null, news_opt_in: false, terms_version: 'x',
  terms_accepted_at: '2026-12-01T00:00:00Z', wallet_address: null, wallet_verified_at: null, avatar_imp: null };
const server = { requests: new Map(), calls: [], down: false, held: [] }; // held: the Impz the made-up wallet holds
const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const fakeToken = `${b64({ alg: 'none' })}.${b64({ sub: player.id, session_id: player.sessionId, exp: 4102444800 })}.test`;

// The server function, as the test stand-in: the same message and signature rules as the real one.
async function walletFunction(body, origin) {
  server.calls.push(body.action);
  if (body.action === 'start') {
    if (profile.age_group !== '18_plus') return [403, { error: 'Connecting a wallet is for players aged 18 and over.' }];
    const address = cleanAddress(body.address);
    if (!address) return [400, { error: 'bad' }];
    if (profile.wallet_address) return [409, { error: 'Your account already has a wallet. Disconnect it first to link a different one.' }];
    const request = { id: crypto.randomUUID(), address, origin, message: buildMessage({ username: profile.username, address, origin }) };
    server.requests.clear();
    server.requests.set(request.id, request);
    return [200, { request_id: request.id, message: request.message }];
  }
  if (body.action === 'finish') {
    if (!isUuid(body.request_id) || !isSignature(body.signature)) return [400, { error: 'bad' }];
    const request = server.requests.get(body.request_id);
    server.requests.delete(body.request_id);
    if (!request) return [400, { error: 'This link request has expired or was already used. Please start again.' }];
    const ok = await signatureMatches({ ...request, signature: body.signature, client: { verifyMessage: async () => false } });
    if (!ok) return [400, { error: 'That signature does not match this wallet. Please start again.' }];
    Object.assign(profile, { wallet_address: request.address, wallet_verified_at: new Date().toISOString() });
    return [200, { linked: true }];
  }
  if (body.action === 'disconnect') {
    Object.assign(profile, { wallet_address: null, wallet_verified_at: null, avatar_imp: null });
    return [200, { linked: false }];
  }
  // Profile pictures: same rules as the real function, with the blockchain replaced by server.held.
  if (body.action === 'imps') {
    if (!profile.wallet_address) return [409, { error: 'Connect a wallet first. Use Connect Wallet in the account menu.' }];
    if (profile.avatar_imp && !server.held.includes(profile.avatar_imp)) profile.avatar_imp = null;
    return [200, { imps: server.held, picture: profile.avatar_imp }];
  }
  if (body.action === 'picture') {
    const imp = body.imp === null ? null : cleanImp(body.imp);
    if (imp === undefined) return [400, { error: 'bad' }];
    if (imp !== null && !server.held.includes(imp)) return [403, { error: 'That Impling is not in your connected wallet.' }];
    profile.avatar_imp = imp;
    return [200, { picture: imp }];
  }
  return [400, { error: 'bad' }];
}

const cors = [['Access-Control-Allow-Origin', BASE], ['Access-Control-Allow-Headers', 'authorization, apikey, x-client-info, content-type, accept, accept-profile, prefer'],
  ['Access-Control-Allow-Methods', 'GET, POST, PATCH']];
const outside = []; // anything that tried to leave this computer
listeners.push(async m => {
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const answer = (status, body) => send('Fetch.fulfillRequest', {
    requestId, responseCode: status, body: Buffer.from(JSON.stringify(body)).toString('base64'),
    responseHeaders: [['Content-Type', 'application/json'], ...cors].map(([name, value]) => ({ name, value })),
  });
  if (request.method === 'OPTIONS') return answer(200, {});
  if (request.url.includes('/functions/v1/wallet')) {
    const origin = request.headers.Origin ?? request.headers.origin;
    if (server.down) return answer(503, { error: 'We could not reach the blockchain to check your signature. Please try again in a minute.' });
    return answer(...await walletFunction(JSON.parse(request.postData), origin));
  }
  if (request.url.includes('/rest/v1/profiles')) return answer(200, profile);
  // Glyph's sign-in service is answered here too: the test never contacts it.
  if (request.url.startsWith('https://auth.privy.io/')) return answer(200, { url: 'https://glyph.invalid', name: 'Glyph' });
  outside.push(request.url);
  return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
});
await send('Fetch.enable', { patterns: [{ urlPattern: `${SUPABASE_URL}/*` }, { urlPattern: 'https://*' }, { urlPattern: 'wss://*' }] });

// Test wallets: one says it is MetaMask, one Rabby. personal_sign is answered by a throwaway key here.
await send('Runtime.addBinding', { name: '__testSign' });
listeners.push(async m => {
  if (m.method !== 'Runtime.bindingCalled' || m.params.name !== '__testSign') return;
  const { ticket, message, address } = JSON.parse(m.params.payload);
  const account = Object.values(wallets).find(w => w.address.toLowerCase() === address.toLowerCase());
  const signature = account ? await account.signMessage({ message: { raw: message } }) : null;
  await js(`window.__signed[${JSON.stringify(ticket)}](${JSON.stringify(signature)})`);
});
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  localStorage.setItem(${JSON.stringify(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`)}, JSON.stringify({
    access_token: ${JSON.stringify(fakeToken)}, refresh_token: 'test', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
    user: { id: ${JSON.stringify(player.id)}, aud: 'authenticated', role: 'authenticated', email: 'tester@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' } }));
  window.__walletCalls = []; window.__signed = {}; window.__testWallet = { reject: null, address: ${JSON.stringify(wallets.a.address)} };
  window.__wallets = {};
  const makeWallet = (name, rdns, flags) => {
    const on = {}; let accounts = [];
    const emit = (event, value) => (on[event] || []).forEach(fn => fn(value));
    const provider = { ...flags,
      async request({ method, params }) {
        window.__walletCalls.push(method);
        const rejected = () => Object.assign(new Error('User rejected the request.'), { code: 4001 });
        switch (method) {
          case 'eth_requestAccounts': case 'wallet_requestPermissions':
            if (window.__testWallet.reject === 'connect') throw rejected();
            accounts = [window.__testWallet.address]; emit('accountsChanged', accounts);
            return method === 'eth_requestAccounts' ? accounts : [{ parentCapability: 'eth_accounts' }];
          case 'eth_accounts': return accounts;
          case 'eth_chainId': return '0x1237';
          case 'net_version': return '4663';
          case 'wallet_switchEthereumChain': return null;
          case 'wallet_revokePermissions': accounts = []; return null;
          case 'personal_sign': {
            if (window.__testWallet.reject === 'sign') throw rejected();
            if (window.__testWallet.switchWhileSigning) { const to = window.__testWallet.switchWhileSigning; window.__testWallet.switchWhileSigning = null; window.__wallets[name].switchTo(to); }
            const ticket = String(Math.random());
            const signed = new Promise(resolve => { window.__signed[ticket] = resolve; });
            window.__testSign(JSON.stringify({ ticket, message: params[0], address: params[1] }));
            return signed;
          }
          default: throw Object.assign(new Error('Unsupported ' + method), { code: 4200 });
        }
      },
      on(event, fn) { (on[event] ||= []).push(fn); },
      removeListener(event, fn) { on[event] = (on[event] || []).filter(f => f !== fn); },
      once(event, fn) { const once = v => { this.removeListener(event, once); fn(v); }; this.on(event, once); },
    };
    window.__wallets[name] = { switchTo(address) { accounts = [address]; window.__testWallet.address = address; emit('accountsChanged', accounts); } };
    const detail = Object.freeze({ info: { uuid: crypto.randomUUID(), name, rdns,
      icon: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1 1%22%3E%3Crect width=%221%22 height=%221%22/%3E%3C/svg%3E' }, provider });
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
    window.addEventListener('eip6963:requestProvider', announce); announce();
    return provider;
  };
  window.ethereum = makeWallet('MetaMask', 'io.metamask', { isMetaMask: true });
  makeWallet('Rabby Wallet', 'io.rabby', { isRabby: true });
` });

// --- helpers for the flow ---------------------------------------------------------------
const modalOpen = () => js("!!document.querySelector('[data-rk] [role=dialog]')");
const ourDialog = () => js("document.querySelector('dialog.wallet-dialog')?.open ? document.querySelector('dialog.wallet-dialog').textContent : null");
const openConnect = async () => {
  await click('.card-nav__avatar'); await sleep(150);
  await clickText('Connect Wallet');
  await waitFor("!!document.querySelector('[data-rk] [role=dialog]')", "RainbowKit's pop-up", 2500);
  await sleep(400);
};
const shot = async name => { // SHOTS=folder node tests/wallet-browser-check.mjs  saves pictures to look at
  if (!process.env.SHOTS) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/${name}.png`, Buffer.from(data, 'base64'));
};
const walletButtons = () => js("[...document.querySelectorAll('[data-rk] [role=dialog] button')].map(b=>b.textContent.trim()).filter(Boolean)");
const pick = name => js(`(()=>{const b=[...document.querySelectorAll('[data-rk] [role=dialog] button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(name)}));if(!b)throw new Error('no wallet '+${JSON.stringify(name)});b.click()})()`);
const reset = async () => {
  Object.assign(profile, { wallet_address: null, wallet_verified_at: null, avatar_imp: null });
  server.calls.length = 0;
  await go('/'); await js("window.__testWallet.reject=null");
};
const walletStorage = () => js("[...Object.keys(localStorage),...Object.keys(sessionStorage)].filter(k=>/^(wagmi|rk-|wc@|WCM|@w3m|@appkit|privy-caw|walletconnect)/i.test(k))");

// --- the checks ---------------------------------------------------------------------------
console.log('Connect Wallet in the browser (made-up player and test wallets)');
await size(1440);
await go('/');
await js('ClubSettings.reset()'); // a stopped earlier run may have left a setting on

await check('the menu shows Connect Wallet to a logged-in player, and no wallet code is loaded before it is opened', async () => {
  await click('.card-nav__avatar'); await sleep(150);
  const items = await js("[...document.querySelectorAll('.profile-menu__item')].map(i=>i.textContent)");
  assert.deepEqual(items, ['Connect Wallet', 'My Profile', 'Log Out']);
  const loaded = await js("performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/WalletLink|metamask|rainbow/i.test(n))");
  assert.deepEqual(loaded, []);
  await key('Escape', 'Escape', 27);
});

await check("RainbowKit's pop-up lists the wallets in one group: MetaMask, Rabby, Glyph (WalletConnect waits for its project ID)", async () => {
  await openConnect(); await shot('computer');
  const text = await js("document.querySelector('[data-rk] [role=dialog]').textContent");
  const buttons = await walletButtons();
  for (const name of ['MetaMask', 'Rabby', 'Glyph']) assert.ok(buttons.some(b => b.startsWith(name)), `${name} missing: ${buttons}`);
  if (!process.env.VITE_WALLETCONNECT_PROJECT_ID) assert.ok(!buttons.some(b => /WalletConnect/.test(b)), 'WalletConnect shown without a project ID');
  assert.equal((text.match(/Popular/g) || []).length, 1, 'the "Popular" group is missing or repeated');
});

await check('computer: the wide layout, with the wallets on the left and "What is a Wallet?" on the right', async () => {
  const r = await js(`(()=>{const d=document.querySelector('[data-rk] [role=document]');const find=t=>[...d.querySelectorAll('*')].find(e=>e.children.length===0&&e.textContent.trim()===t);
    const box=e=>e&&e.getBoundingClientRect();const c=box(find('Connect a Wallet')),w=box(find('What is a Wallet?')),g=box(find('Get a Wallet')),l=box(find('Learn More'));
    const close=d.querySelector('button[aria-label=Close]');
    return {panel:Math.round(box(d).width),left:c&&c.x,right:w&&w.x,get:!!g,learn:!!l,close:!!close&&getComputedStyle(close).borderRadius}})()`);
  assert.ok(r.panel >= 700, `pop-up only ${r.panel}px wide`);
  assert.ok(r.left < r.right, 'the panels are not side by side');
  assert.ok(r.get && r.learn, 'Get a Wallet or Learn More missing');
  assert.ok(r.close, 'no close button');
  if (process.env.DEBUG === 'more') console.log('       backdrops:', await js("[...document.querySelectorAll('[data-rk] *')].map(e=>[e.tagName,e.getAttribute('role'),getComputedStyle(e).backgroundColor,Math.round(e.getBoundingClientRect().width),getComputedStyle(e).opacity,getComputedStyle(e).animationName]).filter(x=>x[3]>=1000).slice(0,6)"));
});

await check('wallet logos load', async () => {
  const logos = await js("[...document.querySelectorAll('[data-rk] [role=dialog] img, [data-rk] [role=dialog] [style*=background-image]')].map(e=>e.tagName==='IMG'?(e.complete&&e.naturalWidth>0):true)");
  assert.ok(logos.length >= 3, `only ${logos.length} logos`);
  assert.ok(logos.every(Boolean), 'a logo did not load');
});

await check('"Get a Wallet" opens its own screen, with its pictures loaded, and Back returns', async () => {
  await clickText('Get a Wallet'); await sleep(800); await shot('get-a-wallet');
  const imgs = await js("[...document.querySelectorAll('[data-rk] [role=dialog] img')].map(i=>i.complete&&i.naturalWidth>0)");
  assert.ok(imgs.length >= 2 && imgs.every(Boolean), `pictures: ${imgs}`);
  await js("[...document.querySelectorAll('[data-rk] [role=dialog] button')].find(b=>b.textContent.trim()==='Back').click()"); await sleep(500);
  assert.ok(await js("[...document.querySelectorAll('[data-rk] h1')].some(h=>h.textContent==='Connect a Wallet')"));
});

await check('the page behind the pop-up does not scroll (our own scroll lock)', async () => {
  assert.equal(await js("getComputedStyle(document.documentElement).overflow"), 'hidden');
});

await check("the pop-up uses RainbowKit's dark theme and rounded font (from wallet.css, no inline theme)", async () => {
  const r = await js(`(()=>{const d=document.querySelector('[data-rk] [role=dialog]');const box=[...d.querySelectorAll('*')].find(e=>getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)');
    const root=getComputedStyle(document.documentElement);return {bg:getComputedStyle(box).backgroundColor,font:getComputedStyle([...d.querySelectorAll('h1')].find(h=>h.textContent==='Connect a Wallet')).fontFamily,inlineTheme:!!document.querySelector('style[data-rk], [data-rk] style'),
      card:root.getPropertyValue('--color-card').trim()}})()`);
  assert.equal(r.bg, 'rgb(26, 27, 31)'); // #1A1B1F, RainbowKit's dark modal background
  assert.match(r.font, /^SFRounded, ui-rounded/);
  assert.equal(r.inlineTheme, false);
});

await check('the round close button closes it', async () => {
  await click("[data-rk] [role=dialog] button[aria-label=Close]"); await sleep(600);
  assert.equal(await modalOpen(), false);
  assert.deepEqual(server.calls, []);
  await openConnect();
});

await check('closing the pop-up without choosing does nothing and leaves nothing saved', async () => {
  await key('Escape', 'Escape', 27); await sleep(600);
  assert.equal(await modalOpen(), false);
  assert.equal(await ourDialog(), null);
  assert.deepEqual(server.calls, []);
  assert.equal(await js("getComputedStyle(document.documentElement).overflow"), 'visible');
});

await check('rejecting the connection in the wallet links nothing', async () => {
  await reset();
  await js("window.__testWallet.reject='connect'");
  await openConnect(); await pick('MetaMask'); await sleep(1200);
  assert.equal(await ourDialog(), null);
  assert.deepEqual(server.calls, []);
  await key('Escape', 'Escape', 27); await sleep(500);
});

await check('MetaMask: connect, see the free-signature notice with the short address, sign, linked', async () => {
  await reset();
  await openConnect(); await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  const short = `0x${wallets.a.address.slice(2, 6).toLowerCase()}…${wallets.a.address.slice(-5).toLowerCase()}`;
  const text = await ourDialog();
  assert.match(text, /Signing is free: no transaction and no gas fee/);
  assert.ok(text.includes(`The shortened address (${short}) will be shown next to your username on the Members page`), text);
  assert.match(text, /never ask for your recovery phrase or private key/);
  await clickText('Sign free message');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.textContent.includes('Wallet linked')", 'linked');
  assert.equal(profile.wallet_address, wallets.a.address.toLowerCase());
  assert.deepEqual(server.calls, ['start', 'finish']);
});

await check('the only things asked of the wallet: connect, account, chain and one personal_sign', async () => {
  const calls = new Set(await js('window.__walletCalls'));
  for (const call of calls) assert.ok(['eth_requestAccounts', 'eth_accounts', 'eth_chainId', 'net_version', 'personal_sign', 'wallet_requestPermissions', 'wallet_revokePermissions', 'wallet_switchEthereumChain'].includes(call), call);
  assert.ok(calls.has('personal_sign'));
});

await check('after linking, the wallet connection ends and nothing wallet-related stays in browser storage', async () => {
  await clickText('Done'); await sleep(300);
  assert.deepEqual(await walletStorage(), []);
});

await check('the menu now shows the shortened address instead of Connect Wallet', async () => {
  await click('.card-nav__avatar'); await sleep(150);
  const items = await js("[...document.querySelectorAll('.profile-menu__item')].map(i=>i.textContent)");
  assert.equal(items[0], `0x${wallets.a.address.slice(2, 6).toLowerCase()}…${wallets.a.address.slice(-5).toLowerCase()}`);
  assert.ok(!items.includes('Connect Wallet'));
  await key('Escape', 'Escape', 27);
});

await check('My Profile: short address, date verified, Disconnect asks "Are you sure?" and Cancel keeps it', async () => {
  await go('/profile');
  await waitFor("!!document.querySelector('.profile__wallet')", 'the wallet on My Profile');
  assert.match(await js("document.querySelector('.profile__wallet').textContent"), /^0x[0-9a-f]{4}…[0-9a-f]{5}Verified on /);
  await clickText('Disconnect wallet'); await sleep(200);
  assert.match(await js("document.querySelector('dialog[open]').textContent"), /Are you sure\?/);
  await js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Cancel').click()"); await sleep(200);
  assert.ok(profile.wallet_address, 'Cancel disconnected it');
});

const pickerText = () => js("document.querySelector('dialog[open]').textContent");
const navPicture = () => js("document.querySelector('.card-nav__avatar img')?.getAttribute('src') ?? null");

await check('profile picture: a wallet with no Impz is told so; nothing is set', async () => {
  server.held = [];
  await clickText('Choose an Imp');
  await waitFor("!document.querySelector('dialog[open]')?.textContent.includes('Checking')", 'the wallet check');
  assert.match(await pickerText(), /no Impz in your connected wallet yet\. Only Impz can be used/);
  assert.equal(profile.avatar_imp, null);
  await js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Close').click()"); await sleep(200);
});

await check('profile picture: only the Impz in the wallet are offered; choosing one shows it on My Profile and in the navbar', async () => {
  server.held = [7, 250]; server.calls.length = 0;
  await clickText('Choose an Imp');
  await waitFor("document.querySelectorAll('.profile__imp').length === 2", 'the Impz in the wallet');
  await shot('picker');
  const offered = await js("[...document.querySelectorAll('.profile__imp')].map(b=>{const i=b.querySelector('img');return [b.textContent,new URL(i.src).pathname]})");
  assert.deepEqual(offered, [['#7', '/imps/7.png'], ['#250', '/imps/250.png']]);
  await waitFor("[...document.querySelectorAll('.profile__imp img')].every(i=>i.complete&&i.naturalWidth===64)", 'the pictures (64 x 64, from this site)');
  await js("[...document.querySelectorAll('.profile__imp')].find(b=>b.textContent==='#250').click()");
  await waitFor("!!document.querySelector('.form__message--success')", 'the picture to save');
  assert.equal(profile.avatar_imp, 250);
  assert.deepEqual(server.calls, ['imps', 'picture']);
  assert.equal(await js("document.querySelector('.form__message--success').textContent"), 'Profile picture set to Imp #250.');
  assert.equal(await js("document.querySelector('.profile__picture').getAttribute('alt')"), 'Imp #250');
  assert.equal(await navPicture(), '/imps/250.png');
  assert.equal(await js("getComputedStyle(document.querySelector('.card-nav__avatar img')).imageRendering"), 'pixelated');
  assert.equal(await js("document.querySelector('.card-nav__avatar').getAttribute('aria-label')"), 'Account menu');
});

await check('profile picture: the chosen Imp is marked, and an Imp that left the wallet is taken down', async () => {
  await clickText('Change picture');
  await waitFor("document.querySelectorAll('.profile__imp').length === 2", 'the picker');
  assert.deepEqual(await js("[...document.querySelectorAll('.profile__imp')].map(b=>b.getAttribute('aria-pressed'))"), ['false', 'true']);
  await js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Close').click()"); await sleep(200);
  server.held = [7]; // #250 was sold
  await clickText('Change picture');
  await waitFor("document.querySelectorAll('.profile__imp').length === 1", 'the picker');
  await sleep(300);
  assert.equal(profile.avatar_imp, null);
  assert.equal(await navPicture(), null, 'the sold Imp is still in the navbar');
  await js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Close').click()"); await sleep(200);
});

await check('profile picture: Remove takes it down; a made-up request for an Imp not in the wallet is refused by the server', async () => {
  await clickText('Choose an Imp');
  await waitFor("document.querySelectorAll('.profile__imp').length === 1", 'the picker');
  await js("document.querySelector('.profile__imp').click()");
  await waitFor("!!document.querySelector('.form__message--success')", 'the picture to save');
  assert.equal(profile.avatar_imp, 7);
  await clickText('Remove');
  await waitFor("document.querySelector('.form__message--success')?.textContent === 'Profile picture removed.'", 'Remove');
  assert.equal(profile.avatar_imp, null);
  assert.deepEqual(await walletFunction({ action: 'picture', imp: 250 }), [403, { error: 'That Impling is not in your connected wallet.' }]);
  for (const imp of [0, 2223, 1.5, '7', -1, true]) assert.equal((await walletFunction({ action: 'picture', imp }))[0], 400, `accepted ${JSON.stringify(imp)}`);
  assert.equal(profile.avatar_imp, null);
  await clickText('Choose an Imp');
  await waitFor("!!document.querySelector('.profile__imp')", 'the picker');
  await js("document.querySelector('.profile__imp').click()");
  await waitFor("!!document.querySelector('.profile__picture[alt]')", 'the picture, for the next check');
});

await check('Disconnect wallet goes through the server and clears it', async () => {
  await clickText('Disconnect wallet'); await sleep(200);
  assert.match(await js("document.querySelector('dialog[open]').textContent"), /and your profile picture taken down/);
  await js("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Disconnect wallet').click()");
  await waitFor("!!document.querySelector('.form__message--success')", 'Wallet disconnected');
  assert.equal(profile.wallet_address, null);
  assert.ok(server.calls.includes('disconnect'));
  assert.match(await js("document.querySelector('.form__readonly:not(.profile__wallet)') && document.body.textContent"), /No wallet linked/);
  assert.equal(profile.avatar_imp, null, 'the picture stayed after disconnecting');
  assert.equal(await navPicture(), null);
  assert.match(await js('document.body.textContent'), /Connect a wallet to use one of your Impz\. Only Impz can be used\./);
  assert.equal(await js("[...document.querySelectorAll('button')].some(b=>/Choose an Imp|Change picture/.test(b.textContent))"), false);
});

await check('Rabby: rejecting the signature links nothing and says so; Try again then works', async () => {
  await reset();
  await js("window.__testWallet.address=" + JSON.stringify(wallets.b.address));
  await openConnect(); await pick('Rabby');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await js("window.__testWallet.reject='sign'");
  await clickText('Sign free message');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.textContent.includes('Wallet not linked')", 'the error');
  assert.match(await ourDialog(), /You cancelled the signature. Nothing was linked./);
  assert.equal(profile.wallet_address, null);
  await js("window.__testWallet.reject=null");
  await clickText('Try again');
  await waitFor("!!document.querySelector('[data-rk] [role=dialog]')", 'the pop-up again', 2500); await sleep(400);
  await pick('Rabby');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await clickText('Sign free message');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.textContent.includes('Wallet linked')", 'linked');
  assert.equal(profile.wallet_address, wallets.b.address.toLowerCase());
  await clickText('Done');
});

await check('switching wallet part way through stops and asks to start again', async () => {
  await reset();
  await js("window.__testWallet.address=" + JSON.stringify(wallets.a.address));
  await openConnect(); await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await js(`window.__wallets.MetaMask.switchTo(${JSON.stringify(wallets.b.address)})`); await sleep(800);
  assert.match(await ourDialog() ?? '', /You switched or disconnected your wallet part way through/);
  assert.equal(profile.wallet_address, null);
  assert.deepEqual(server.calls, []);
  await clickText('Close');
});

await check('switching wallet while the signature is being made: nothing is sent to the server, nothing linked', async () => {
  await reset();
  await js("window.__testWallet.address=" + JSON.stringify(wallets.a.address));
  await openConnect(); await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await js(`window.__testWallet.switchWhileSigning=${JSON.stringify(wallets.b.address)}`);
  await clickText('Sign free message'); await sleep(250);
  assert.match(await ourDialog() ?? '', /You switched or disconnected your wallet part way through/);
  assert.deepEqual(server.calls, ['start']);
  assert.equal(profile.wallet_address, null);
  await clickText('Close');
});

await check('Cancel on the notice signs nothing', async () => {
  await reset();
  await openConnect(); await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await clickText('Cancel'); await sleep(400);
  assert.equal(await ourDialog(), null);
  assert.deepEqual(server.calls, []);
  assert.ok(!(await js('window.__walletCalls')).slice(-3).includes('personal_sign'));
});

await check('if the server cannot check the signature, the player is told to try again and nothing is linked', async () => {
  await reset();
  server.down = true;
  await openConnect(); await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  await clickText('Sign free message');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.textContent.includes('Wallet not linked')", 'the error');
  assert.match(await ourDialog(), /try again/i);
  server.down = false;
  await clickText('Close');
});

await check('keyboard only: Tab to the menu, Enter on Connect Wallet, choose a wallet, sign with Enter', async () => {
  await reset();
  await js("document.querySelector('.card-nav__avatar').focus()");
  await key('Enter', 'Enter', 13); await sleep(200);
  for (let i = 0; i < 6 && (await js("document.activeElement?.textContent")) !== 'Connect Wallet'; i++) await key('Tab', 'Tab', 9);
  assert.equal(await js('document.activeElement.textContent'), 'Connect Wallet');
  await key('Enter', 'Enter', 13);
  await waitFor("!!document.querySelector('[data-rk] [role=dialog]')", "RainbowKit's pop-up", 2500); await sleep(500);
  for (let i = 0; i < 12 && !/^MetaMask/.test(await js("document.activeElement?.textContent?.trim() ?? ''")); i++) await key('Tab', 'Tab', 9);
  assert.match(await js("document.activeElement.textContent.trim()"), /^MetaMask/);
  const ring = await js("(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle+' '+s.outlineWidth+' '+s.outlineColor+' | '+s.boxShadow+' | '+s.backgroundColor})()");
  assert.doesNotMatch(ring, /^none/, `no visible focus ring: ${ring}`);
  await key('Enter', 'Enter', 13);
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  for (let i = 0; i < 6 && (await js("document.activeElement?.textContent")) !== 'Sign free message'; i++) await key('Tab', 'Tab', 9);
  await key('Enter', 'Enter', 13);
  await waitFor("document.querySelector('dialog.wallet-dialog')?.textContent.includes('Wallet linked')", 'linked');
  await key('Escape', 'Escape', 27); await sleep(300);
});

await check('phone size: the pop-up and the notice fit a 320px screen', async () => {
  await reset();
  // RainbowKit picks its phone layout from the browser's identity (like a real phone), not the width.
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  await size(320, 640, true); await go('/');
  await openConnect();
  await shot('phone');
  const r = await js("(()=>{const b=document.querySelector('[data-rk] [role=document]').getBoundingClientRect();return [b.left,b.right,document.documentElement.scrollWidth,b.bottom,innerHeight]})()");
  assert.ok(r[0] >= -0.5 && r[1] <= 320.5 && r[2] <= 320, `pop-up ${r}`);
  assert.ok(Math.abs(r[3] - r[4]) <= 1, `not a sheet at the bottom: ends at ${r[3]} of ${r[4]}`);
  const tops = await js("[...document.querySelectorAll('[data-rk] [role=dialog] img')].filter(i=>i.width>=40).map(i=>Math.round(i.getBoundingClientRect().top))");
  assert.ok(tops.length >= 2 && new Set(tops).size === 1, `logos not in a row: ${tops}`); // Rabby has no phone app, so phones show two
  await pick('MetaMask');
  await waitFor("document.querySelector('dialog.wallet-dialog')?.open", 'the confirm step');
  const d = await js("(()=>{const b=document.querySelector('dialog.wallet-dialog').getBoundingClientRect();return [b.left,b.right,document.documentElement.scrollWidth]})()");
  assert.ok(d[0] >= 0 && d[1] <= 320 && d[2] <= 320, `notice ${d}`);
  await clickText('Cancel');
  await send('Emulation.setUserAgentOverride', { userAgent: '' }); await size(1440);
});

await check('Settings: the pop-up stays dark in light and high contrast, keeps its own font and size, and reduced motion still works', async () => {
  await reset();
  await js("ClubSettings.set('theme','light');ClubSettings.set('contrast','on');ClubSettings.set('textSize','xlarge');ClubSettings.set('easyFont','on');ClubSettings.set('motion','reduce')");
  await openConnect(); await shot('light-theme');
  const r = await js(`(()=>{const d=document.querySelector('[data-rk] [role=dialog]');const s=getComputedStyle(d);
    const box=[...d.querySelectorAll('*')].find(e=>getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)');
    const any=[...d.querySelectorAll('*')].map(e=>getComputedStyle(e)).find(c=>parseFloat(c.transitionDuration)>0||parseFloat(c.animationDuration)>0);
    const h=[...d.querySelectorAll('h1')].find(h=>h.textContent==='Connect a Wallet');
    return {bg:getComputedStyle(box).backgroundColor,text:getComputedStyle(h).color,zoom:s.zoom,font:getComputedStyle(h).fontFamily,moving:!!any}})()`);
  assert.equal(r.bg, 'rgb(26, 27, 31)');
  assert.equal(r.text, 'rgb(255, 255, 255)');
  assert.equal(r.zoom, '1');
  assert.match(r.font, /^SFRounded, ui-rounded/);
  assert.equal(r.moving, false);
  await key('Escape', 'Escape', 27); await sleep(300);
  await js('ClubSettings.reset()');
});

await check('a 13 to 17 player is not offered a wallet, and My Profile says why', async () => {
  await reset(); profile.age_group = '13_17';
  try {
    await go('/profile');
    await waitFor("!!document.querySelector('.form-page')", 'My Profile');
    const text = await js('document.body.textContent');
    assert.match(text, /Connecting a wallet is for players aged 18 and over/);
    assert.match(text, /Log Out/, 'the account menu is there');
    assert.doesNotMatch(text, /Connect Wallet/);
  } finally { profile.age_group = '18_plus'; }
});

// Logged-out visitors (menu shows only Log In and Sign Up) are checked in tests/browser-check.mjs.
await check('only the expected security-policy block: RainbowKit\u2019s scroll-lock style, nothing else', async () => {
  const csp = await js('window.__csp');
  assert.deepEqual(csp.filter(v => !/^style-src-elem inline$/.test(v)), []);
});
await check('nothing tried to reach another website (wallet companies, tracking, Supabase)', async () => {
  assert.deepEqual(outside, []);
});
await check('no script errors', async () => assert.deepEqual(errors, []));
if (process.env.DEBUG) { console.log('CSP', await js('window.__csp')); console.log('ERRORS', errors.map(e => e.slice(0, 300))); }

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
quit(failures ? 1 : 0);
