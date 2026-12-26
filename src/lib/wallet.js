// Small wallet helpers that every page may use. The large wallet code lives in src/wallet/
// and only loads when a player opens the Connect Wallet pop-up.
import { supabase } from './supabase.js';

// 0x71c7…8976f: "0x", the next 4 characters, "…", then the last 5 (as on the Members page).
export const shortAddress = address => `0x${address.slice(2, 6)}…${address.slice(-5)}`;

// Calls the "wallet" server function. Always answers { error } or the function's reply.
export async function walletRequest(action, details = {}) {
  const { data, error } = await supabase.functions.invoke('wallet', { body: { action, ...details } });
  if (!error) return data;
  const body = await error.context?.json?.().catch(() => null);
  return { error: body?.error ?? 'Something went wrong. Please try again.' };
}
