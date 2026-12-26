// Wallet checks that need no database or network: run with  node tests/wallet-rules-check.mjs
// (also part of npm test). Uses made-up wallets created fresh on every run.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { HttpRequestError } from 'viem';
import { buildMessage, ChainUnavailable, CHAIN_ID, cleanAddress, isSignature, isUuid, signatureMatches, statementFor }
  from '../supabase/functions/wallet/rules.js';

let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ok   ${name}`); }
  catch (e) { failures++; console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`); }
};

const files = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});
const OUR_CODE = [...files('src'), ...files('supabase/functions')].filter(p => /\.(js|jsx|mjs)$/.test(p));

console.log('Our code only ever asks a wallet for a free signature');
await check('no transactions, approvals, typed data or raw signing anywhere in src/ or the server functions', async () => {
  const FORBIDDEN = /eth_sendTransaction|eth_signTransaction|eth_sendRawTransaction|eth_signTypedData|signTypedData|sendTransaction|writeContract|useSendTransaction|useWriteContract|useSignTypedData|eth_sign\b|wallet_sendCalls|\bapprove\s*\(|setApprovalForAll|increaseAllowance|permit\s*\(/;
  const found = OUR_CODE.filter(p => FORBIDDEN.test(readFileSync(p, 'utf8'))).map(p => `${p}: ${readFileSync(p, 'utf8').match(FORBIDDEN)[0]}`);
  assert.deepEqual(found, []);
});
await check('the browser signs with personal_sign (useSignMessage) and nothing else', async () => {
  const code = readFileSync('src/wallet/WalletLink.jsx', 'utf8');
  assert.match(code, /useSignMessage/);
  assert.deepEqual(code.match(/\buse(Send|Write|Sign)\w*/g).filter(n => n !== 'useSignMessage'), []);
});
await check('no page asks for a recovery phrase or private key', async () => {
  const asks = OUR_CODE.filter(p => p.startsWith('src')).filter(p => /<input[^>]*(seed|mnemonic|private.?key|recovery)/i.test(readFileSync(p, 'utf8')));
  assert.deepEqual(asks, []);
});
await check("Glyph's answer names that main.jsx looks for still exist in the installed package", async () => {
  const pkg = files('node_modules/@privy-io/cross-app-connect/dist/esm').filter(p => p.endsWith('.mjs')).map(p => readFileSync(p, 'utf8')).join('');
  const main = readFileSync('src/main.jsx', 'utf8');
  for (const name of ['privy_cross_app_type', 'PRIVY_CROSS_APP_CONNECT_RESPONSE']) {
    assert.ok(pkg.includes(name), `package no longer uses ${name}`);
    assert.ok(main.includes(name), `main.jsx no longer checks ${name}`);
  }
});

console.log('Input checks');
await check('addresses: only 0x + 40 hex characters, stored in lower case, never the zero address', async () => {
  const good = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';
  assert.equal(cleanAddress(good), good.toLowerCase());
  for (const bad of [undefined, null, 42, '', '0x', good + '0', good.slice(0, -1), 'x' + good.slice(1), '0x0000000000000000000000000000000000000000',
    `0x71C7656EC7ab88b098defB751B7401B5f6d8976'; drop table profiles;--`, '<script>alert(1)</script>', ['0x71C7656EC7ab88b098defB751B7401B5f6d8976F'],
    ` ${good}`, `${good}\n`]) {
    assert.equal(cleanAddress(bad), null, `accepted ${JSON.stringify(bad)}`);
  }
});
await check('signatures: hex only, even length, 132 to 8192 characters', async () => {
  assert.ok(isSignature('0x' + 'ab'.repeat(65)));
  for (const bad of [undefined, '', '0x', '0x' + 'ab'.repeat(64), '0x' + 'ab'.repeat(65) + 'a', '0x' + 'zz'.repeat(65), '0x' + 'ab'.repeat(4096),
    "0x' or 1=1 --", { signature: '0x' }]) {
    assert.equal(isSignature(bad), false, `accepted ${String(bad).slice(0, 40)}`);
  }
});
await check('request ids: only real UUIDs', async () => {
  assert.ok(isUuid('2f1b6f8e-0d2a-4c5e-9b7a-1c2d3e4f5a6b'));
  for (const bad of ['', 'x', "2f1b6f8e-0d2a-4c5e-9b7a-1c2d3e4f5a6b' or '1'='1", '2F1B6F8E-0D2A-4C5E-9B7A-1C2D3E4F5A6B', null]) assert.equal(isUuid(bad), false);
});

console.log('The message');
const wallet = privateKeyToAccount(generatePrivateKey());
const other = privateKeyToAccount(generatePrivateKey());
const origin = 'http://localhost:8080';
const now = new Date('2026-12-26T12:00:00Z');
const message = buildMessage({ username: 'Test_Imp', address: wallet.address.toLowerCase(), origin, now });
await check('Sign-In with Ethereum format, with the exact sentence, site, chain 4663 and a 5-minute expiry', async () => {
  const lines = message.split('\n');
  assert.equal(lines[0], 'localhost:8080 wants you to sign in with your Ethereum account:');
  assert.equal(lines[1], wallet.address); // checksummed, as the standard asks
  assert.equal(lines[3], 'Link this wallet to the Club Impz account Test_Imp. This is free: no transaction and no gas fee.');
  assert.ok(lines.includes(`URI: ${origin}`) && lines.includes('Version: 1') && lines.includes(`Chain ID: ${CHAIN_ID}`));
  assert.equal(CHAIN_ID, 4663);
  assert.ok(lines.includes('Issued At: 2026-12-26T12:00:00.000Z') && lines.includes('Expiration Time: 2026-12-26T12:05:00.000Z'));
  assert.match(message, /\nNonce: [A-Za-z0-9]{8,}\n/);
});
await check('every message gets a fresh one-time code', async () => {
  const again = buildMessage({ username: 'Test_Imp', address: wallet.address.toLowerCase(), origin, now });
  assert.notEqual(again.match(/Nonce: (\w+)/)[1], message.match(/Nonce: (\w+)/)[1]);
});
await check('the sentence is the one the player is shown', async () => {
  assert.equal(statementFor('J00BA'), 'Link this wallet to the Club Impz account J00BA. This is free: no transaction and no gas fee.');
});

console.log('Signature checks (every forgery must be refused)');
const noSmartWallet = { verifyMessage: async () => false }; // stands in for Robinhood Chain: no smart wallet here
const verify = (signature, msg = message, address = wallet.address.toLowerCase(), client = noSmartWallet) =>
  signatureMatches({ address, message: msg, signature, client });
const good = await wallet.signMessage({ message });
await check('a real signature from the right wallet is accepted', async () => assert.equal(await verify(good), true));
for (const [name, signature, msg] of [
  ['signed by a different wallet', await other.signMessage({ message }), message],
  ['damaged signature (one character changed)', good.slice(0, 20) + (good[20] === 'a' ? 'b' : 'a') + good.slice(21), message],
  ['all-zero signature', '0x' + '00'.repeat(65), message],
  ['changed text', await wallet.signMessage({ message: message.replace('This is free', 'This costs nothing') }), message],
  ['changed website', await wallet.signMessage({ message: message.replaceAll('localhost:8080', 'evil.example') }), message],
  ['changed chain', await wallet.signMessage({ message: message.replace('Chain ID: 4663', 'Chain ID: 1') }), message],
  ['changed username', await wallet.signMessage({ message: message.replace('Test_Imp', 'J00BA') }), message],
]) {
  await check(`refused: ${name}`, async () => assert.equal(await verify(signature, msg), false));
}
await check('refused: a real signature claimed for someone else’s address', async () =>
  assert.equal(await verify(good, message, other.address.toLowerCase()), false));
await check('if the blockchain cannot be reached, the check refuses safely (asks to try again)', async () => {
  const down = { verifyMessage: async () => { throw new HttpRequestError({ url: 'https://rpc.example' }); } };
  await assert.rejects(verify(await other.signMessage({ message }), message, wallet.address.toLowerCase(), down), ChainUnavailable);
});
await check('a smart-wallet check that errors for any other reason counts as "no match"', async () => {
  const broken = { verifyMessage: async () => { throw new Error('execution reverted'); } };
  assert.equal(await verify(await other.signMessage({ message }), message, wallet.address.toLowerCase(), broken), false);
});

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
