// The one Supabase client for the whole site. The publishable key is meant to be public;
// the secret key never belongs here.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');

// Read before the client starts: it clears the link details from the address bar as it signs in.
// Reset links (implicit flow, the supabase-js default) arrive as #...&type=recovery.
export const openedFromResetLink = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
// If Supabase sends a reset link to another page (e.g. the home page), move it to the reset page first.
if (openedFromResetLink && window.location.pathname !== '/reset-password') {
  window.history.replaceState(null, '', `/reset-password${window.location.hash}`);
}

export const supabase = createClient(url, key);
