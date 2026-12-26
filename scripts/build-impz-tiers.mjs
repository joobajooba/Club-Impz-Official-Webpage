// Reads the Tier of every Impling from the collection's own metadata and writes it to
// supabase/functions/members/tiers.js. Tiers don't change when an Impling is sold, so this only
// needs running again if the artwork's traits are ever updated. After that, redeploy "members".
// Run: npm run impz-tiers   (npx fetches Deno for this one run, so the site gains no package)
import { writeFile } from 'node:fs/promises';
import { createPublicClient, http, parseAbi } from 'viem';
import { robinhood } from 'viem/chains';

const IMPLINGZ = '0x81d2d1f0e92285cdd22aa3cbc6956b6e1724d029';
const FIRST_ID = 1;
const SUPPLY = 2222;
const abi = parseAbi(['function tokenURI(uint256) view returns (string)']);
const client = createPublicClient({ chain: robinhood, transport: http(process.env.ROBINHOOD_RPC_URL || undefined, { timeout: 20000 }) });

const uris = await client.multicall({
  batchSize: 8192,
  contracts: Array.from({ length: SUPPLY }, (_, i) => ({ address: IMPLINGZ, abi, functionName: 'tokenURI', args: [BigInt(FIRST_ID + i)] })),
});
console.log(`Example metadata: ${uris[0].result}`);

const readTier = async id => {
  const uri = uris[id - FIRST_ID].result;
  if (!uri) throw new Error(`#${id} has no metadata address`);
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(uri);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { attributes } = await res.json();
      const value = String(attributes?.find(a => a.trait_type === 'Tier')?.value ?? '');
      const tier = value.match(/^(?:Tier |T)?([123])$/i)?.[1];
      if (!tier) throw new Error(`unexpected tier "${value}"`);
      return tier;
    } catch (err) {
      if (attempt === 5) throw new Error(`#${id}: ${err.message}`);
      await new Promise(r => setTimeout(r, attempt * 1000));
    }
  }
};

const tiers = new Array(SUPPLY);
let next = 0;
await Promise.all(Array.from({ length: 16 }, async () => {
  while (next < SUPPLY) {
    const i = next++;
    tiers[i] = await readTier(FIRST_ID + i);
    if (i % 200 === 0) console.log(`${i} of ${SUPPLY}`);
  }
}));

await writeFile(new URL('../supabase/functions/members/tiers.js', import.meta.url),
  `// Made by scripts/build-impz-tiers.mjs. One digit per Impling, in order: its tier.\nexport const FIRST_ID = ${FIRST_ID};\nexport const TIERS =\n  '${tiers.join('')}';\n`);
const count = t => tiers.filter(x => x === t).length;
console.log(`Done. Tier 1: ${count('1')}, Tier 2: ${count('2')}, Tier 3: ${count('3')}. OpenSea showed 1,560 for Tier 1 on 26 December 2026.`);
