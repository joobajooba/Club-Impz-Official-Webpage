// The public member list: username, country, join date and Impz counts. Nothing private leaves here.
// Impz counts come from a copy of the blockchain kept in the database, refreshed when it gets old.
import { withSupabase } from '@supabase/server';
import { countByOwner, readOwners } from './holdings.js';
import { FIRST_ID, TIERS } from './tiers.js';

const PAGE_SIZE = 50;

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

const must = ({ data, error }) => {
  if (error) throw error;
  return data;
};

async function refreshHoldings(admin) {
  const ids = Array.from(TIERS, (_, i) => FIRST_ID + i);
  const owners = await readOwners(ids, Deno.env.get('ROBINHOOD_RPC_URL') || undefined);
  must(await admin.rpc('save_impz_holdings', { p_rows: countByOwner(owners, TIERS) }));
  // Profile pictures of Impz that have left the player's wallet come down (owners[0] is Impling #1).
  must(await admin.rpc('clear_sold_pictures', { p_owners: owners }));
}

const handler = withSupabase({ auth: 'publishable', cors: 'disabled' }, async (req, ctx) => {
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  const body = await req.json().catch(() => null);
  const offset = Number.isInteger(body?.offset) && body.offset >= 0 && body.offset <= 1_000_000 ? body.offset : 0;

  const admin = ctx.supabaseAdmin;
  const list = async () => must(await admin.rpc('list_members', { p_limit: PAGE_SIZE, p_offset: offset }));
  let page = await list();

  if (must(await admin.rpc('claim_impz_sync'))) {
    // If the blockchain can't be reached, members still show, with the last counts we have.
    const refresh = refreshHoldings(admin).catch(err => console.error('Impz count refresh failed', err));
    if (page.synced_at) {
      globalThis.EdgeRuntime?.waitUntil(refresh); // answer now, refresh behind the scenes
    } else {
      await refresh; // very first visit: there are no counts to show yet
      page = await list();
    }
  }
  return Response.json(page);
});

export default {
  async fetch(req) {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    let res;
    try {
      res = await handler(req);
    } catch (err) {
      console.error('members failed unexpectedly', err);
      res = Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
    for (const [name, value] of Object.entries(headers)) res.headers.set(name, value);
    return res;
  },
};
