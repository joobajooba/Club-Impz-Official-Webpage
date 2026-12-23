// Live checks against the Supabase project, using only the public key: exactly what anyone could
// do by skipping the website. Sends no emails and saves nothing.
// Run: node --env-file=.env.local tests/accounts-check.mjs
// The database rules (under 13s, terms, usernames, who can read or change profiles) sit behind the
// bot check, so they are tested inside the database instead: tests/database-check.sql
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = createClient(URL, KEY, { auth: { persistSession: false } });
const run = `t${Date.now().toString(36)}`; // unique per run
const FAKE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's test token: real secret keys reject it
const BOT_MSG = 'Please complete the bot check again, then try once more.';
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`); }
};
const refusedByBotCheck = ({ error }) => assert.equal(error?.code, 'captcha_failed', `not refused by the bot check: ${error?.code ?? 'ACCEPTED'}`);

const login = (body, origin = 'http://localhost:8080') =>
  fetch(`${URL}/functions/v1/login`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json().catch(() => null), allow: r.headers.get('access-control-allow-origin') }));

const adult = { username: `${run}_ok`, age_group: '18_plus', terms_accepted: true, terms_version: '2026-12-22-draft' };
const signUp = (captchaToken, meta = adult) => supabase.auth.signUp({
  email: `reject-${run}@example.com`, password: 'a-long-test-password-123', options: { data: meta, captchaToken },
});

console.log('Bot check (Turnstile): refused without a valid check, even when the website is skipped');
for (const [label, token] of [['no check', undefined], ['fake check', FAKE_TOKEN]]) {
  await check(`sign up, ${label}`, async () => refusedByBotCheck(await signUp(token)));
  await check(`sign up as under 13, ${label}`, async () => refusedByBotCheck(await signUp(token, { ...adult, age_group: 'under_13' })));
  await check(`direct login to Supabase, ${label}`, async () => refusedByBotCheck(
    await supabase.auth.signInWithPassword({ email: `reject-${run}@example.com`, password: 'whatever-password', options: { captchaToken: token } })));
  await check(`password reset email, ${label}`, async () => refusedByBotCheck(
    await supabase.auth.resetPasswordForEmail(`reject-${run}@example.com`, { captchaToken: token })));
  await check(`login through the site's login function, ${label}`, async () => {
    for (const username of [`${run}_nobody`, `${run}_other`]) {
      const r = await login({ username, password: 'whatever-password', captchaToken: token });
      assert.deepEqual([r.status, r.body?.error], [400, BOT_MSG], `${username}: ${r.status} ${JSON.stringify(r.body)}`);
    }
  });
}

console.log('Username check');
await check('a fresh username is free; bad formats are never "free"', async () => {
  assert.equal((await supabase.rpc('is_username_available', { p_username: `${run}_new` })).data, true);
  assert.equal((await supabase.rpc('is_username_available', { p_username: 'x' })).data, false);
  assert.equal((await supabase.rpc('is_username_available', { p_username: "a'; drop table profiles;--" })).data, false);
});

console.log('Website roles cannot reach private data');
await check('cannot read or add profiles, read login_attempts or call get_login_email', async () => {
  assert.equal((await supabase.from('profiles').select('*')).error?.code, '42501');
  assert.equal((await supabase.from('profiles').update({ country: 'FR' }).neq('id', crypto.randomUUID())).error?.code, '42501');
  assert.equal((await supabase.from('login_attempts').select('*')).error?.code, '42501');
  assert.equal((await supabase.rpc('get_login_email', { p_username: 'anyone' })).error?.code, '42501');
  assert.equal((await supabase.from('profiles').insert({ id: crypto.randomUUID(), username: 'x' })).error?.code, '42501');
});

console.log('Login function');
await check('bad input gets the generic message', async () => {
  for (const [username, password] of [['', 'x'], ['a'.repeat(50), 'x'], [`${run}_nobody`, '']]) {
    assert.equal((await login({ username, password })).body?.error, 'Username or password is incorrect.');
  }
  const weird = await fetch(`${URL}/functions/v1/login`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{"username": 5, "password": {"$ne": 1}}' });
  assert.equal((await weird.json()).error, 'Username or password is incorrect.');
});
await check('only this site may call it from a browser', async () => {
  assert.equal((await login({ username: `${run}_x`, password: 'y' })).allow, 'http://localhost:8080');
  assert.equal((await login({ username: `${run}_x`, password: 'y' }, 'https://evil.example')).allow, null);
});
if (process.env.LIMIT_USERNAME) { // set by the limit test, after it seeds 30 failures for this name
  await check('a username with 30 recent failures is paused, before the bot check', async () => {
    const r = await login({ username: process.env.LIMIT_USERNAME, password: 'whatever-password' });
    assert.deepEqual([r.status, r.body?.error], [429, 'Too many attempts. Please wait 15 minutes and try again.']);
  });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
