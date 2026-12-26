// Counts how many Impz of each tier every address holds, straight from the blockchain.
import { createPublicClient, http, multicall3Abi, encodeFunctionData, decodeFunctionResult, parseAbi } from 'viem';
import { robinhood } from 'viem/chains';

export const IMPLINGZ = '0x81d2d1f0e92285cdd22aa3cbc6956b6e1724d029'; // on Robinhood Chain (4663)
const ERC721 = parseAbi(['function ownerOf(uint256) view returns (address)']);
const CHUNK = 250; // owners asked for in one request

// Impz ids that exist. A burned one has no owner and comes back as null.
export async function readOwners(ids, rpcUrl) {
  const client = createPublicClient({ chain: robinhood, transport: http(rpcUrl, { retryCount: 3, timeout: 15000 }) });
  const blockNumber = await client.getBlockNumber(); // every chunk reads the same moment
  const chunks = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  // A failed request throws and cancels the refresh; only a single Impling can come back as null.
  const results = await Promise.all(chunks.map(chunk => client.readContract({
    address: robinhood.contracts.multicall3.address,
    abi: multicall3Abi,
    functionName: 'aggregate3',
    blockNumber,
    args: [chunk.map(id => ({
      target: IMPLINGZ,
      allowFailure: true,
      callData: encodeFunctionData({ abi: ERC721, functionName: 'ownerOf', args: [BigInt(id)] }),
    }))],
  })));
  return results.flat().map(({ success, returnData }) =>
    success ? decodeFunctionResult({ abi: ERC721, functionName: 'ownerOf', data: returnData }).toLowerCase() : null);
}

// owners[i] holds the Impling whose tier is tiers[i] ('1', '2' or '3').
export function countByOwner(owners, tiers) {
  const rows = new Map();
  owners.forEach((address, i) => {
    if (!address) return;
    const row = rows.get(address) ?? { address, total: 0, t1: 0, t2: 0, t3: 0 };
    row.total++;
    row[`t${tiers[i]}`]++;
    rows.set(address, row);
  });
  return [...rows.values()];
}
