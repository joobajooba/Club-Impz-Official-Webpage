// Link a wallet to a player's account after they prove they own it with a free signature.
// Actions: start (write the message), finish (check the signature and link), disconnect,
// imps (the Impz the linked wallet holds) and picture (use one of them as the profile picture).
// Everything is checked here: the browser is never trusted.
import { withSupabase } from '@supabase/server';
import { cleanImp, holdsImp, impsHeldBy } from './pictures.js';
import { buildMessage, ChainUnavailable, cleanAddress, isSignature, isUuid, REQUEST_MS, CHAIN_ID, signatureMatches } from './rules.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_PLAYER = 20;  // calls per 15 minutes
const MAX_PER_IP = 60;
const MAX_BODY = 20000;     // characters: room for an oversized signature, so it still uses its request up

const MSG = {
  login: 'Please log in again.',
  confirm: 'Please confirm your email first.',
  tooMany: 'Too many attempts. Please wait 15 minutes and try again.',
  bad: 'Something was wrong with that request. Please start again.',
  site: 'Please link your wallet from the Club Impz website.',
  under18: 'Connecting a wallet is for players aged 18 and over.',
  hasWallet: 'Your account already has a wallet. Disconnect it first to link a different one.',
  expired: 'This link request has expired or was already used. Please start again.',
  noMatch: 'That signature does not match this wallet. Please start again.',
  taken: 'This wallet is already linked to another account.',
  chain: 'We could not reach the blockchain to check your signature. Please try again in a minute.',
  chainImps: 'We could not reach the blockchain to check your Impz. Please try again in a minute.',
  noWallet: 'Connect a wallet first. Use Connect Wallet in the account menu.',
  notYours: 'That Impling is not in your connected wallet.',
};
const reply = (status, body) => Response.json(typeof body === 'string' ? { error: body } : body, { status });

// Sites allowed to call this from a browser. Same ALLOWED_ORIGINS setting as the login function.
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

// Keyed hash, as in the login function: a stored ip_hash can't be turned back into an address.
const HASH_KEY = (() => {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const secret = keys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret) throw new Error('No secret key available to the wallet function');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
})();
const hashIp = async ip => {
  const bytes = await crypto.subtle.sign('HMAC', await HASH_KEY, new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
};

// The login session inside a token that Supabase has already accepted.
const sessionIdOf = token => {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '='))).session_id;
  } catch {
    return null;
  }
};

const must = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const handler = withSupabase({ auth: 'publishable', cors: 'disabled' }, async (req, ctx) => {
  if (req.method !== 'POST') return reply(405, 'Method not allowed.');
  const admin = ctx.supabaseAdmin;

  // Who is asking: checked with Supabase itself, so a logged-out or fake token is refused.
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!token || token.length > 4096) return reply(401, MSG.login);
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (authError || !user) return reply(401, MSG.login);
  const sessionId = sessionIdOf(token);
  if (!isUuid(sessionId)) return reply(401, MSG.login);
  if (!user.email_confirmed_at) return reply(403, MSG.confirm);

  // Record this attempt FIRST, then count, so a burst sent at once can't slip past the limit.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const ipHash = ip ? await hashIp(ip) : null;
  must(await admin.from('wallet_attempts').insert({ user_id: user.id, ip_hash: ipHash }));
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const recent = async (column, value) => {
    const { count, error } = await admin.from('wallet_attempts').select('id', { count: 'exact', head: true })
      .eq(column, value).gte('created_at', since);
    if (error) throw error;
    return count ?? 0;
  };
  if ((await recent('user_id', user.id)) > MAX_PER_PLAYER || (ipHash && (await recent('ip_hash', ipHash)) > MAX_PER_IP)) {
    return reply(429, MSG.tooMany);
  }
  must(await admin.rpc('clean_wallet_tables'));

  const text = await req.text();
  if (text.length > MAX_BODY) return reply(413, MSG.bad);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, MSG.bad);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, MSG.bad);
  const origin = req.headers.get('origin');

  if (body.action === 'start') {
    const address = cleanAddress(body.address);
    if (!address) return reply(400, MSG.bad);
    if (!ORIGINS.includes(origin)) return reply(403, MSG.site); // the site address only ever comes from this list
    const profile = must(await admin.from('profiles').select('username, wallet_address, age_group').eq('id', user.id).single());
    if (profile.age_group !== '18_plus') return reply(403, MSG.under18);
    if (profile.wallet_address) return reply(409, MSG.hasWallet);

    const now = new Date();
    const request = {
      id: crypto.randomUUID(),
      user_id: user.id,
      session_id: sessionId,
      address,
      origin,
      chain_id: CHAIN_ID,
      message: buildMessage({ username: profile.username, address, origin, now }),
      expires_at: new Date(now.getTime() + REQUEST_MS).toISOString(),
    };
    // One open request per player: a new one replaces the old.
    must(await admin.from('wallet_requests').upsert(request, { onConflict: 'user_id' }));
    return reply(200, { request_id: request.id, message: request.message });
  }

  if (body.action === 'finish') {
    if (!isUuid(body.request_id)) return reply(400, MSG.bad);
    // Use the request up in one step BEFORE checking anything else, even a malformed signature:
    // whatever happens next, it can never be used again.
    const request = must(await admin.from('wallet_requests').delete()
      .eq('id', body.request_id).eq('user_id', user.id).eq('session_id', sessionId)
      .select().maybeSingle());
    if (!request || new Date(request.expires_at) <= new Date()) return reply(400, MSG.expired);
    if (!isSignature(body.signature)) return reply(400, MSG.noMatch);
    if (origin !== request.origin) return reply(403, MSG.site);

    let ok;
    try {
      ok = await signatureMatches({
        address: request.address, message: request.message, signature: body.signature,
        rpcUrl: Deno.env.get('ROBINHOOD_RPC_URL') || undefined,
      });
    } catch (err) {
      if (err instanceof ChainUnavailable) return reply(503, MSG.chain);
      throw err;
    }
    if (!ok) return reply(400, MSG.noMatch);

    // Ownership is proven: only now may we say the wallet is taken (never by whom).
    const result = must(await admin.rpc('link_wallet', { p_user: user.id, p_address: request.address }));
    if (result === 'under_18') return reply(403, MSG.under18);
    if (result === 'taken') return reply(409, MSG.taken);
    if (result === 'has_wallet') return reply(409, MSG.hasWallet);
    return reply(200, { linked: true });
  }

  if (body.action === 'disconnect') {
    must(await admin.rpc('unlink_wallet', { p_user: user.id }));
    await admin.from('wallet_requests').delete().eq('user_id', user.id);
    return reply(200, { linked: false });
  }

  if (body.action === 'imps' || body.action === 'picture') {
    const imp = body.action === 'picture' && body.imp !== null ? cleanImp(body.imp) : null;
    if (body.action === 'picture' && body.imp !== null && !imp) return reply(400, MSG.bad);
    const profile = must(await admin.from('profiles').select('wallet_address, avatar_imp').eq('id', user.id).single());
    const wallet = profile.wallet_address;
    if (!wallet && !(body.action === 'picture' && imp === null)) return reply(409, MSG.noWallet);
    const rpcUrl = Deno.env.get('ROBINHOOD_RPC_URL') || undefined;
    // set_avatar only writes while the profile still has this wallet, so a disconnect in between wins.
    const setPicture = async value => must(await admin.rpc('set_avatar', { p_user: user.id, p_wallet: wallet, p_imp: value }));

    try {
      if (body.action === 'imps') {
        const imps = await impsHeldBy(wallet, rpcUrl);
        let picture = profile.avatar_imp;
        if (picture && !imps.includes(picture)) { await setPicture(null); picture = null; } // sold or moved: take it down
        return reply(200, { imps, picture });
      }
      if (imp !== null && !(await holdsImp(wallet, imp, rpcUrl))) return reply(403, MSG.notYours);
    } catch (err) {
      if (err instanceof ChainUnavailable) return reply(503, MSG.chainImps);
      throw err;
    }
    if (wallet) await setPicture(imp);
    return reply(200, { picture: imp });
  }

  return reply(400, MSG.bad);
});

export default {
  async fetch(req) {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    let res;
    try {
      res = await handler(req);
    } catch (err) {
      console.error('wallet failed unexpectedly', err?.code ?? err?.name ?? 'error');
      res = Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
    for (const [name, value] of Object.entries(headers)) res.headers.set(name, value);
    return res;
  },
};
