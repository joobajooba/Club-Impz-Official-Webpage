// Profile pictures: a player may only use an Impling their linked wallet holds right now.
// Only the Implingz contract is ever asked, so no other collection can be used.
import { createPublicClient, http, parseAbi } from 'viem';
import { robinhood } from 'viem/chains';
import { IMPLINGZ, readOwners } from '../members/holdings.js';
import { ChainUnavailable, isNetworkError } from './rules.js';

export const FIRST_IMP = 1;
export const LAST_IMP = 2222;
const ERC721 = parseAbi(['function ownerOf(uint256) view returns (address)']);

// An Impling number from the browser, or undefined if it isn't one.
export const cleanImp = value => (Number.isInteger(value) && value >= FIRST_IMP && value <= LAST_IMP ? value : undefined);

const chainCall = async fn => {
  try {
    return await fn();
  } catch (err) {
    if (isNetworkError(err)) throw new ChainUnavailable('blockchain unreachable');
    throw err;
  }
};

// Every Impling the address holds, lowest number first. `read` is swappable for the offline test.
export async function impsHeldBy(address, rpcUrl, read = readOwners) {
  const ids = Array.from({ length: LAST_IMP - FIRST_IMP + 1 }, (_, i) => FIRST_IMP + i);
  const owners = await chainCall(() => read(ids, rpcUrl));
  return ids.filter((_, i) => owners[i] === address);
}

// True only if the address holds this Impling now. A burned one has no owner, so it is false.
export async function holdsImp(address, id, rpcUrl, client) {
  const reader = client ?? createPublicClient({ chain: robinhood, transport: http(rpcUrl, { retryCount: 2, timeout: 15000 }) });
  return chainCall(async () => {
    try {
      const owner = await reader.readContract({ address: IMPLINGZ, abi: ERC721, functionName: 'ownerOf', args: [BigInt(id)] });
      return owner.toLowerCase() === address;
    } catch (err) {
      if (isNetworkError(err)) throw err;
      return false; // the contract refused (no such Impling): not theirs
    }
  });
}
