// The wallet function's checks that need no database: input shapes, the message, the signature.
// Kept apart so tests/wallet-rules-check.mjs can run them on this computer.
import { createPublicClient, getAddress, http, verifyMessage } from 'viem';
import { robinhood } from 'viem/chains';
import { createSiweMessage, generateSiweNonce } from 'viem/siwe';

export const CHAIN_ID = robinhood.id; // 4663: the proof always uses Robinhood Chain
export const REQUEST_MS = 5 * 60 * 1000;
const ZERO = '0x0000000000000000000000000000000000000000';
const MAX_SIGNATURE = 8192; // characters; a normal one is 132, smart wallets' are longer

export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

// A wallet address in lower case, or null if it isn't one (the zero address never is).
export function cleanAddress(value) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value)) return null;
  const address = value.toLowerCase();
  return address === ZERO ? null : address;
}

export const isSignature = value =>
  typeof value === 'string' && value.length >= 132 && value.length <= MAX_SIGNATURE && value.length % 2 === 0 && /^0x[0-9a-fA-F]+$/.test(value);

export const statementFor = username =>
  `Link this wallet to the Club Impz account ${username}. This is free: no transaction and no gas fee.`;

// The whole message, written by the server: Sign-In with Ethereum (EIP-4361), signed with personal_sign.
export function buildMessage({ username, address, origin, now = new Date() }) {
  const url = new URL(origin);
  return createSiweMessage({
    domain: url.host,
    address: getAddress(address),
    statement: statementFor(username),
    uri: url.origin,
    version: '1',
    chainId: CHAIN_ID,
    nonce: generateSiweNonce(),
    issuedAt: now,
    expirationTime: new Date(now.getTime() + REQUEST_MS),
  });
}

// True if a blockchain error means "couldn't reach it", not "the signature is wrong".
export const isNetworkError = err =>
  !!err?.walk?.(e => ['HttpRequestError', 'TimeoutError', 'RpcRequestError', 'WebSocketRequestError'].includes(e.name));

export class ChainUnavailable extends Error {}

// Normal wallets first (no network needed); only if that fails, a smart wallet on Robinhood Chain.
export async function signatureMatches({ address, message, signature, rpcUrl, client }) {
  try {
    if (await verifyMessage({ address, message, signature })) return true;
  } catch {
    // not a normal signature: may still be a smart wallet's
  }
  const chain = client ?? createPublicClient({ chain: robinhood, transport: http(rpcUrl, { retryCount: 2, timeout: 10000 }) });
  try {
    return (await chain.verifyMessage({ address, message, signature })) === true;
  } catch (err) {
    if (isNetworkError(err)) throw new ChainUnavailable('blockchain unreachable');
    return false;
  }
}
