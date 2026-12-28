// Tries to break wallet linking on the LIVE project, using only made-up accounts and wallets.
// Run: node --env-file=.env.local tests/wallet-attack-check.mjs
// - Made-up accounts (walletcheck-…@example.com) are created directly in the database with the
//   Supabase command-line tool, given a login session, and deleted again at the end, even on failure.
// - Wallets are throwaway keys made on each run. Real members are never read or touched.
// - Requests go one by one (a few bursts of 10 at most) and stay under the attempt limits.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const URL_ = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SITE = 'http://localhost:8080';
if (!URL_ || !KEY) throw new Error('Run with --env-file=.env.local');
const RUN = `wc${Date.now().toString(36)}`;
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`); }
};

// --- database steps through the Supabase command-line tool -----------------------------
const dir = mkdtempSync(join(tmpdir(), 'wallet-check-'));
const sql = (query, readOnly = false) => {
  const file = join(dir, 'q.sql');
  writeFileSync(file, query);
  let out;
  try {
    out = execFileSync('npx', ['supabase@latest', 'db', 'query', '--remote', '--yes', ...(readOnly ? ['--read-only'] : []), '--output-format', 'json', '-f', file],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`database step failed: ${(e.stdout + e.stderr).match(/"message":"[^"]*"/)?.[0] ?? e.message}`);
  }
  return JSON.parse(out.slice(out.indexOf('{'))).rows ?? [];
};
const cleanUp = () => sql(`
  delete from public.wallet_attempts where user_id in (select id from auth.users where email like 'walletcheck-%@example.com');
  delete from auth.users where email like 'walletcheck-%@example.com';`);

// Made-up players with a real login session (a refresh token swapped for a normal access token).
async function makePlayers(specs, tag = '') {
  const rows = specs.map((s, i) => ({ ...s, id: crypto.randomUUID(), session: crypto.randomUUID(), refresh: crypto.randomUUID().replaceAll('-', '').slice(0, 12),
    username: `${RUN}_${tag}${i}`.slice(0, 20), email: `walletcheck-${RUN}-${tag}${i}@example.com` }));
  sql(rows.map(p => `
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', '${p.id}', 'authenticated', 'authenticated', '${p.email}', '', now(),
      '{"provider":"email","providers":["email"]}', '${JSON.stringify({ username: p.username, age_group: p.age ?? '18_plus', terms_accepted: true, terms_version: '2026-12-22-draft' })}',
      now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.sessions (id, user_id, created_at, updated_at, aal) values ('${p.session}', '${p.id}', now(), now(), 'aal1');
    insert into auth.refresh_tokens (instance_id, token, user_id, revoked, created_at, updated_at, session_id)
    values ('00000000-0000-0000-0000-000000000000', '${p.refresh}', '${p.id}', false, now(), now(), '${p.session}');`).join('\n'));
  for (const p of rows) {
    const res = await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: p.refresh }),
    });
    const body = await res.json();
    if (!body.access_token) throw new Error(`could not log in made-up player: ${res.status} ${body.error_code ?? body.msg ?? ''}`);
    p.token = body.access_token;
  }
  // "Unconfirmed" players get their login first, then lose their confirmation: the token stays valid.
  const unconfirmed = rows.filter(p => p.unconfirmed).map(p => `'${p.id}'`);
  if (unconfirmed.length) sql(`update auth.users set email_confirmed_at = null where id in (${unconfirmed.join(',')})`);
  return rows;
}

const call = (token, body, { origin = SITE, apikey = KEY, raw } = {}) =>
  fetch(`${URL_}/functions/v1/wallet`, {
    method: 'POST',
    headers: { ...(apikey ? { apikey } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: raw ?? JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json().catch(() => null), cors: r.headers.get('access-control-allow-origin'), text: '' }));
const rest = (path, { token, method = 'GET', body } = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    method, headers: { apikey: KEY, Authorization: `Bearer ${token ?? KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body && JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
const walletOf = id => sql(`select wallet_address from public.profiles where id = '${id}'`, true)[0]?.wallet_address ?? null;
const avatarOf = id => sql(`select avatar_imp from public.profiles where id = '${id}'`, true)[0]?.avatar_imp ?? null;
const refused = (r, what) => assert.ok(r.status >= 400 && !r.body?.linked && !r.body?.request_id, `${what}: ${r.status} ${JSON.stringify(r.body)}`);
const linked = r => r.status === 200 && r.body?.linked === true;
const forgetAttempts = ids => sql(`delete from public.wallet_attempts where user_id in (${ids.map(i => `'${i}'`).join(',')})`);

// Start, sign the server's message with a throwaway key, return what finish needs.
const startAndSign = async (player, wallet, sign = m => m) => {
  const start = await call(player.token, { action: 'start', address: wallet.address });
  assert.equal(start.status, 200, `start: ${JSON.stringify(start.body)}`);
  return { request_id: start.body.request_id, message: start.body.message, signature: await wallet.signMessage({ message: sign(start.body.message) }) };
};

let players = [];
try {
  console.log('Setting up made-up players on the live project');
  cleanUp();
  players = await makePlayers([{}, {}, {}, {}, {}, { age: '13_17' }, { unconfirmed: true }, {}]);
  const [A, B, C, D, E, Teen, Unconfirmed, Limits] = players;
  const ids = players.map(p => p.id);
  const w = Array.from({ length: 6 }, () => privateKeyToAccount(generatePrivateKey()));

  console.log('Logins and other websites');
  await check('no login token: refused', async () => refused(await call(null, { action: 'start', address: w[0].address }), 'no token'));
  await check('fake login token: refused', async () => refused(await call('not.a.token', { action: 'start', address: w[0].address }), 'fake'));
  await check('forged login token (someone else’s id, signature kept): refused', async () => {
    const [h, payload, s] = A.token.split('.');
    const forged = JSON.parse(Buffer.from(payload, 'base64url'));
    forged.sub = B.id;
    refused(await call(`${h}.${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${s}`, { action: 'start', address: w[0].address }), 'forged');
  });
  await check('no site key: refused before anything runs', async () => refused(await call(A.token, { action: 'start', address: w[0].address }, { apikey: null }), 'no apikey'));
  await check('a different website: refused, and the browser is not allowed to read the answer', async () => {
    const r = await call(A.token, { action: 'start', address: w[0].address }, { origin: 'https://evil.example' });
    refused(r, 'other site'); assert.equal(r.cors, null);
  });
  await check('no website at all (a script, not a browser): refused at start', async () =>
    refused(await call(A.token, { action: 'start', address: w[0].address }, { origin: null }), 'no origin'));
  await check('unconfirmed email: refused', async () => refused(await call(Unconfirmed.token, { action: 'start', address: w[0].address }), 'unconfirmed'));
  await check('logged-out session (token still unexpired): refused', async () => {
    const [gone] = await makePlayers([{}], 'g');
    const out = await fetch(`${URL_}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${gone.token}` } });
    assert.equal(out.status, 204, `log out: ${out.status}`);
    refused(await call(gone.token, { action: 'start', address: w[0].address }), 'logged out');
    players.push(gone);
  });

  console.log('Bad input, including SQL and script injection in every field');
  const injections = ["' or '1'='1", "'; drop table public.profiles; --", '<script>alert(1)</script>', '{"$gt":""}', '../../etc/passwd', '\u0000', 'x'.repeat(5000)];
  await check('start: bad, zero, injected and oversized addresses are refused', async () => {
    for (const address of [undefined, '', '0x', '0x0000000000000000000000000000000000000000', `${w[0].address}0`, ...injections, [w[0].address], { a: 1 }]) {
      refused(await call(A.token, { action: 'start', address }), `address ${String(address).slice(0, 30)}`);
    }
  });
  await forgetAttempts(ids);
  await check('unknown, missing or injected actions are refused', async () => {
    for (const action of [undefined, 'link', 'START', ...injections.slice(0, 4)]) refused(await call(A.token, { action, address: w[0].address }), `action ${action}`);
  });
  await check('broken, empty, array and oversized request bodies are refused', async () => {
    for (const raw of ['', 'not json', '[]', 'null', JSON.stringify({ action: 'start', address: w[0].address, pad: 'x'.repeat(20000) })]) {
      refused(await call(A.token, null, { raw }), `body ${raw.slice(0, 20)}`);
    }
  });
  await forgetAttempts(ids);
  await check('finish: injected request ids and signatures are refused', async () => {
    for (const value of injections) {
      refused(await call(A.token, { action: 'finish', request_id: value, signature: '0x' + 'ab'.repeat(65) }), `request id ${value.slice(0, 20)}`);
      refused(await call(A.token, { action: 'finish', request_id: crypto.randomUUID(), signature: value }), `signature ${value.slice(0, 20)}`);
    }
  });
  await check('the database is unharmed and nothing was linked', async () => {
    assert.equal(walletOf(A.id), null);
    assert.ok(sql('select count(*)::int n from public.profiles', true)[0].n >= players.length);
  });
  await forgetAttempts(ids);

  console.log('Forged signatures');
  await check('empty, damaged, all-zero, oversized and other-wallet signatures are refused, and each uses the request up', async () => {
    for (const [name, make] of [
      ['empty', () => ''],
      ['damaged', s => s.slice(0, 30) + (s[30] === 'a' ? 'b' : 'a') + s.slice(31)],
      ['all zero', () => '0x' + '00'.repeat(65)],
      ['oversized', () => '0x' + 'ab'.repeat(5000)],
      ['different wallet', async (_, m) => w[1].signMessage({ message: m })],
    ]) {
      const { request_id, signature, message } = await startAndSign(A, w[0]);
      refused(await call(A.token, { action: 'finish', request_id, signature: await make(signature, message) }), name);
      refused(await call(A.token, { action: 'finish', request_id, signature }), `${name}: the real signature afterwards (request already used)`);
    }
    assert.equal(walletOf(A.id), null);
  });
  await forgetAttempts(ids);
  await check('a message with changed text, website, chain or username is refused', async () => {
    for (const [name, change] of [
      ['text', m => m.replace('This is free', 'This costs nothing')],
      ['website', m => m.replaceAll('localhost:8080', 'evil.example')],
      ['chain', m => m.replace('Chain ID: 4663', 'Chain ID: 1')],
      ['username', m => m.replace(A.username, B.username)],
    ]) {
      const { request_id, signature } = await startAndSign(A, w[0], change);
      refused(await call(A.token, { action: 'finish', request_id, signature }), name);
    }
    assert.equal(walletOf(A.id), null);
  });
  await forgetAttempts(ids);

  console.log('Requests: other players, other sessions, expiry, reuse');
  await check("another player's request (even with its valid signature) is refused", async () => {
    const { request_id, signature } = await startAndSign(A, w[0]);
    refused(await call(B.token, { action: 'finish', request_id, signature }), 'B used A’s request');
    assert.equal(walletOf(B.id), null);
    assert.ok(linked(await call(A.token, { action: 'finish', request_id, signature })), 'A could not finish after B’s try');
    await call(A.token, { action: 'disconnect' });
  });
  await check('a request from another login session of the same player is refused', async () => {
    const second = crypto.randomUUID(); const refresh = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
    sql(`insert into auth.sessions (id, user_id, created_at, updated_at, aal) values ('${second}', '${C.id}', now(), now(), 'aal1');
         insert into auth.refresh_tokens (instance_id, token, user_id, revoked, created_at, updated_at, session_id) values ('00000000-0000-0000-0000-000000000000', '${refresh}', '${C.id}', false, now(), now(), '${second}');`);
    const token = (await (await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: refresh }) })).json()).access_token;
    const { request_id, signature } = await startAndSign(C, w[2]);
    refused(await call(token, { action: 'finish', request_id, signature }), 'other session');
    assert.equal(walletOf(C.id), null);
  });
  await check('an expired request is refused', async () => {
    const { request_id, signature } = await startAndSign(C, w[2]);
    sql(`update public.wallet_requests set expires_at = now() - interval '1 second' where id = '${request_id}'`);
    refused(await call(C.token, { action: 'finish', request_id, signature }), 'expired');
    assert.equal(walletOf(C.id), null);
  });
  await forgetAttempts(ids);
  await check('reusing a signature: the same one sent 10 times at once links exactly once', async () => {
    const { request_id, signature } = await startAndSign(D, w[3]);
    const results = await Promise.all(Array.from({ length: 10 }, () => call(D.token, { action: 'finish', request_id, signature })));
    assert.equal(results.filter(linked).length, 1, results.map(r => r.status).join(','));
    refused(await call(D.token, { action: 'finish', request_id, signature }), 'once more afterwards');
  });
  await check('one wallet per account: a second wallet is refused until the first is disconnected', async () => {
    const r = await call(D.token, { action: 'start', address: w[4].address });
    refused(r, 'second wallet'); assert.match(r.body.error, /Disconnect it first/);
  });
  await forgetAttempts(ids);

  console.log('One account per wallet');
  await check('two accounts claiming one wallet at the same moment: exactly one wins; the other is told only "already linked"', async () => {
    const [a, b] = await Promise.all([startAndSign(A, w[5]), startAndSign(B, w[5])]);
    const [ra, rb] = await Promise.all([call(A.token, { action: 'finish', ...a }), call(B.token, { action: 'finish', ...b })]);
    assert.equal([ra, rb].filter(linked).length, 1, `${ra.status} ${rb.status}`);
    const loser = linked(ra) ? rb : ra;
    assert.equal(loser.status, 409);
    assert.equal(loser.body.error, 'This wallet is already linked to another account.');
    assert.doesNotMatch(JSON.stringify(loser.body), new RegExp(`${A.username}|${B.username}|${A.id}|${B.id}`));
  });
  await check('a wallet already linked elsewhere is only revealed after the signature proves ownership', async () => {
    // D holds w[3]. E asks to link w[3] but cannot sign with it: E is told the signature failed, not that it is taken.
    const start = await call(E.token, { action: 'start', address: w[3].address });
    assert.equal(start.status, 200);
    const r = await call(E.token, { action: 'finish', request_id: start.body.request_id, signature: await w[0].signMessage({ message: start.body.message }) });
    refused(r, 'E'); assert.doesNotMatch(r.body.error, /already linked/);
  });
  await forgetAttempts(ids);

  console.log('Skipping the website: straight to the database');
  await check('a player cannot write, change or clear their wallet address directly', async () => {
    for (const body of [{ wallet_address: w[0].address.toLowerCase(), wallet_verified_at: new Date().toISOString() }, { wallet_address: null, wallet_verified_at: null }, { wallet_verified_at: new Date().toISOString() }]) {
      const r = await rest(`profiles?id=eq.${D.id}`, { token: D.token, method: 'PATCH', body });
      assert.ok(r.status >= 400, `${JSON.stringify(body)}: ${r.status}`);
    }
    assert.equal(walletOf(D.id), w[3].address.toLowerCase());
  });
  await check('a visitor cannot write or read any wallet address', async () => {
    assert.ok((await rest(`profiles?id=eq.${D.id}`, { method: 'PATCH', body: { wallet_address: null } })).status >= 400);
    assert.ok((await rest('profiles?select=wallet_address')).status >= 400);
  });
  await check("a player can read their own address but not other players' full addresses", async () => {
    const own = await rest('profiles?select=id,wallet_address', { token: D.token });
    assert.deepEqual(own.body, [{ id: D.id, wallet_address: w[3].address.toLowerCase() }]);
  });
  await check('the requests, attempts and security log tables cannot be read or changed', async () => {
    for (const table of ['wallet_requests', 'wallet_attempts', 'wallet_log']) {
      for (const token of [D.token, undefined]) {
        const read = await rest(`${table}?select=*`, { token });
        assert.ok(read.status >= 400 || (Array.isArray(read.body) && read.body.length === 0), `${table} read: ${read.status}`);
        assert.ok((await rest(table, { token, method: 'POST', body: { user_id: D.id } })).status >= 400, `${table} write`);
      }
    }
  });
  await check('the server-only database functions cannot be called directly', async () => {
    for (const [fn, args] of [['link_wallet', { p_user: E.id, p_address: w[0].address.toLowerCase() }], ['unlink_wallet', { p_user: D.id }], ['clean_wallet_tables', {}], ['list_members', { p_limit: 1, p_offset: 0 }], ['clear_sold_pictures', { p_owners: [] }]]) {
      for (const token of [E.token, undefined]) assert.ok((await rest(`rpc/${fn}`, { token, method: 'POST', body: args })).status >= 400, `${fn}`);
    }
    assert.equal(walletOf(E.id), null); assert.equal(walletOf(D.id), w[3].address.toLowerCase());
  });
  await forgetAttempts(ids);

  console.log('Profile pictures (D has a made-up wallet that holds no Impz; E has no wallet)');
  await check('a player with no wallet is told to connect one, and nothing is saved', async () => {
    for (const body of [{ action: 'imps' }, { action: 'picture', imp: 5 }]) assert.equal((await call(E.token, body)).status, 409, body.action);
    assert.equal(avatarOf(E.id), null);
  });
  await check('picture numbers that are not 1 to 2,222 are refused', async () => {
    for (const imp of [0, 2223, -1, 1.5, '7', true, {}, [5], '1; drop table profiles', 1e9, undefined]) {
      const r = await call(D.token, { action: 'picture', imp });
      assert.equal(r.status, 400, `${JSON.stringify(imp)}: ${r.status}`);
    }
    assert.equal(avatarOf(D.id), null);
  });
  await check('an Impling that is not in the wallet is refused (checked on the blockchain)', async () => {
    const r = await call(D.token, { action: 'picture', imp: 1 });
    assert.deepEqual([r.status, r.body], [403, { error: 'That Impling is not in your connected wallet.' }]);
    assert.equal(avatarOf(D.id), null);
  });
  await check('the Impz list shows only what the wallet holds, and a picture it no longer holds is taken down', async () => {
    sql(`update public.profiles set avatar_imp = 5 where id = '${D.id}'`); // as if #5 had been chosen, then sold
    const r = await call(D.token, { action: 'imps' });
    assert.deepEqual([r.status, r.body], [200, { imps: [], picture: null }]);
    assert.equal(avatarOf(D.id), null);
  });
  await check("a player cannot set or clear a picture directly, or read anyone else's", async () => {
    sql(`update public.profiles set avatar_imp = 5 where id = '${D.id}'`);
    for (const body of [{ avatar_imp: 1 }, { avatar_imp: null }]) {
      assert.ok((await rest(`profiles?id=eq.${D.id}`, { token: D.token, method: 'PATCH', body })).status >= 400, JSON.stringify(body));
    }
    assert.ok((await rest(`profiles?id=eq.${E.id}`, { token: D.token, method: 'PATCH', body: { avatar_imp: 1 } })).status >= 400 || avatarOf(E.id) === null);
    assert.ok((await rest('profiles?select=avatar_imp')).status >= 400, 'a visitor read pictures');
    assert.deepEqual((await rest('profiles?select=id,avatar_imp', { token: E.token })).body, [{ id: E.id, avatar_imp: null }]);
    for (const token of [D.token, undefined]) {
      assert.ok((await rest('rpc/set_avatar', { token, method: 'POST', body: { p_user: D.id, p_wallet: w[3].address.toLowerCase(), p_imp: 1 } })).status >= 400, 'set_avatar called');
    }
    assert.equal(avatarOf(D.id), 5);
  });
  await forgetAttempts(ids);

  console.log("Disconnecting, and other players' wallets");
  await check("disconnecting can't reach someone else's wallet, whatever the request says", async () => {
    await call(E.token, { action: 'disconnect', user_id: D.id, p_user: D.id, address: w[3].address });
    assert.equal(walletOf(D.id), w[3].address.toLowerCase());
  });
  await check('disconnecting your own wallet clears the address, the date and the picture, and is logged', async () => {
    assert.equal((await call(D.token, { action: 'disconnect' })).status, 200);
    const [row] = sql(`select wallet_address, wallet_verified_at, avatar_imp from public.profiles where id = '${D.id}'`, true);
    assert.deepEqual(row, { wallet_address: null, wallet_verified_at: null, avatar_imp: null }); // the picture goes with the wallet
    const log = sql(`select action from public.wallet_log where user_id = '${D.id}' order by id`, true).map(r => r.action);
    assert.deepEqual(log, ['linked', 'disconnected']);
  });

  console.log('Members page');
  await check('13 to 17s can link a wallet, but the Members page never shows it; adults show only the short form', async () => {
    const t = await startAndSign(Teen, w[4]);
    assert.ok(linked(await call(Teen.token, { action: 'finish', ...t })));
    const members = await fetch(`${URL_}/functions/v1/members`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', Origin: SITE }, body: '{"offset":0}' }).then(r => r.json());
    const text = JSON.stringify(members);
    assert.doesNotMatch(text, /0x[0-9a-f]{40}/i, 'a full address left the server');
    assert.doesNotMatch(text, new RegExp(w[4].address.slice(2, 6), 'i'), 'the 13-17 player’s address is shown');
  });
  await forgetAttempts(ids);

  console.log('Limits and answers');
  await check('too many attempts from one player are refused for 15 minutes (each recorded before it is checked)', async () => {
    let last;
    for (let i = 0; i < 20; i++) last = await call(Limits.token, { action: 'nothing' });
    assert.equal(last.status, 400, `20th call: ${last.status}`);
    last = await call(Limits.token, { action: 'nothing' });
    assert.equal(last.status, 429, `21st call: ${last.status}`);
    const good = await call(Limits.token, { action: 'start', address: w[0].address });
    assert.equal(good.status, 429, 'a valid request also waits');
  });
  await check('no answer reveals emails, other players, wallet owners or internal errors', async () => {
    const answers = [await call(B.token, { action: 'finish', request_id: crypto.randomUUID(), signature: '0x' + 'ab'.repeat(65) }),
      await call(B.token, { action: 'start', address: 'bad' }), await call('x', {}), await call(B.token, null, { raw: '{' })];
    for (const a of answers) {
      assert.deepEqual(Object.keys(a.body), ['error']);
      assert.doesNotMatch(a.body.error, /@|0x[0-9a-f]{6}|[0-9a-f]{8}-[0-9a-f]{4}|postgres|sql|stack|at \w+ \(/i, a.body.error);
    }
  });
} finally {
  console.log('Removing the made-up players');
  try { cleanUp(); } catch (e) { failures++; console.log(`  FAIL clean-up: ${e.message.split('\n')[0]} (delete accounts named walletcheck-… by hand)`); }
  const left = sql("select count(*)::int n from auth.users where email like 'walletcheck-%@example.com'", true)[0]?.n;
  console.log(left === 0 ? '  ok   no made-up players left behind' : `  FAIL ${left} made-up players left behind`);
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
