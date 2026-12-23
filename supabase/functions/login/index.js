// Log in with a username and password.
// Looks up the email privately, limits repeated failures, and returns a normal Supabase session.
// The answer never reveals an email address or whether a username exists.
import { withSupabase } from '@supabase/server';

const FAILED = 'Username or password is incorrect.';
const TOO_MANY = 'Too many attempts. Please wait 15 minutes and try again.';
const UNCONFIRMED = 'Please confirm your email first. Check your inbox for the link.';
const BUSY = 'Logging in is busy right now. Please try again in a minute.';
const CAPTCHA_FAILED = 'Please complete the bot check again, then try once more.';
const WINDOW_MS = 15 * 60 * 1000;
// Limits, per 15 minutes. The address can't be fully trusted, so a per-username cap stays too.
const MAX_FAILS_PER_USERNAME_AND_IP = 5; // one visitor guessing one account
const MAX_FAILS_PER_USERNAME = 30;       // many visitors guessing one account (also caps griefers)
const MAX_FAILS_PER_IP = 20;             // one visitor guessing many accounts
const KEEP_ATTEMPTS_MS = 24 * 60 * 60 * 1000;

// Sites allowed to call this from a browser. Set ALLOWED_ORIGINS (comma-separated) at launch.
const ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:8080,http://localhost:5173,http://127.0.0.1:8080,http://127.0.0.1:5173')
  .split(',')
  .map(origin => origin.trim());

const corsHeaders = req => {
  const origin = req.headers.get('origin');
  if (!ORIGINS.includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
};

// Keyed hash: without the server's secret key, a stored ip_hash can't be turned back into an address.
const HASH_KEY = (() => {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const secret = keys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret) throw new Error('No secret key available to the login function');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
})();
const hashIp = async ip => {
  const bytes = await crypto.subtle.sign('HMAC', await HASH_KEY, new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
};

// auth: 'publishable' — callers must send the site's publishable key. ctx.supabaseAdmin uses the
// secret key, which Supabase provides to the function itself; it never reaches the website.
const handler = withSupabase({ auth: 'publishable', cors: 'disabled' }, async (req, ctx) => {
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 });

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: FAILED }, { status: 400 });
  }
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  // Turnstile token from the form, handed to Supabase, which checks it when CAPTCHA is on.
  const captchaToken = typeof body?.captchaToken === 'string' && body.captchaToken.length <= 4096 ? body.captchaToken : undefined;
  if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length === 0 || password.length > 200) {
    return Response.json({ error: FAILED }, { status: 401 });
  }

  const admin = ctx.supabaseAdmin;
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const ipHash = ip ? await hashIp(ip) : null;
  const since = new Date(Date.now() - WINDOW_MS).toISOString();

  // Record this attempt FIRST, then count. Requests sent at the same moment each see the
  // others' rows, so a burst can't slip extra guesses past the limit. Removed again unless
  // the password turns out to be wrong.
  const { data: attempt, error: insertError } = await admin
    .from('login_attempts').insert({ username, ip_hash: ipHash }).select('id').single();
  if (insertError) throw insertError;
  const forgetAttempt = () => admin.from('login_attempts').delete().eq('id', attempt.id);

  const recent = async filters => {
    let query = admin.from('login_attempts').select('id', { count: 'exact', head: true }).gte('created_at', since);
    for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0; // includes this attempt
  };

  // Same limits whether or not the username exists, so they reveal nothing.
  if (
    (await recent({ username })) > MAX_FAILS_PER_USERNAME ||
    (ipHash && (await recent({ username, ip_hash: ipHash })) > MAX_FAILS_PER_USERNAME_AND_IP) ||
    (ipHash && (await recent({ ip_hash: ipHash })) > MAX_FAILS_PER_IP)
  ) {
    await forgetAttempt(); // a refused request is not a guess
    return Response.json({ error: TOO_MANY }, { status: 429 });
  }

  const { data: email, error: lookupError } = await admin.rpc('get_login_email', { p_username: username });
  if (lookupError) throw lookupError;

  // Unknown usernames still go through a real password check, so every failure looks the same.
  const { data, error } = await ctx.supabase.auth.signInWithPassword({
    email: email ?? `no-account-${crypto.randomUUID()}@example.com`,
    password,
    options: { captchaToken },
  });

  if (error?.code === 'invalid_credentials') {
    return Response.json({ error: FAILED }, { status: 401 }); // the attempt row stays: it was a wrong guess
  }
  await forgetAttempt();
  if (error?.code === 'captcha_failed') {
    return Response.json({ error: CAPTCHA_FAILED }, { status: 400 }); // no bot check, no password check
  }
  if (error || !data?.session) {
    // Supabase only says "not confirmed" after the password was right, so this reveals nothing to a guesser.
    if (email && error?.code === 'email_not_confirmed') {
      return Response.json({ error: UNCONFIRMED }, { status: 403 });
    }
    // Anything else (Supabase busy, timeouts) is not the player's fault: don't count it or call it wrong.
    console.error('sign-in error', error?.code ?? error);
    return Response.json({ error: BUSY }, { status: 503 });
  }

  // Success: clear this visitor's failures for this username and tidy up old rows.
  await admin.from('login_attempts').delete().eq('username', username).eq('ip_hash', ipHash);
  await admin.from('login_attempts').delete().lt('created_at', new Date(Date.now() - KEEP_ATTEMPTS_MS).toISOString());

  return Response.json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
});

export default {
  async fetch(req) {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    let res;
    try {
      res = await handler(req);
    } catch (err) {
      console.error('login failed unexpectedly', err);
      res = Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
    for (const [name, value] of Object.entries(headers)) res.headers.set(name, value);
    return res;
  },
};
