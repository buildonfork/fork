import { CHAIN_URL } from './config'; import type { Lang } from '@/ui/parts';
/** how a program reads a chain: plain web requests, no key and no account */
export const connect = (slug: string): { t: string; lang: Lang; code: string }[] => [
  { t: 'TypeScript', lang: 'ts', code: `const url = '${CHAIN_URL}/c/${slug}';

// the chain: its settings, its height and its newest hash
const chain = await fetch(url).then((r) => r.json());
console.log(chain.height, chain.hash);

// the newest block, as raw bytes: 4 bytes length, then the block
const raw = await fetch(\`\${url}/blocks?from=\${chain.height}&to=\${chain.height}\`);
const bytes = new DataView(await raw.arrayBuffer());
console.log('block', bytes.getBigUint64(4, true));

// every new block, the moment it is made
new EventSource(url + '/live').addEventListener('block', (e) => console.log(e.data));` },
  { t: 'Rust', lang: 'rust', code: `// Cargo.toml: serde_json, and reqwest with "blocking" and "json"
use serde_json::Value;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let chain: Value = reqwest::blocking::get("${CHAIN_URL}/c/${slug}")?.json()?;

    println!("{} {}", chain["height"], chain["hash"]);
    Ok(())
}` },
  { t: 'Command line', lang: 'sh', code: `# the chain
curl ${CHAIN_URL}/c/${slug}

# its first 100 blocks, as raw bytes
curl '${CHAIN_URL}/c/${slug}/blocks?from=1&to=100' -o blocks.bin

# every new block, live
curl -N ${CHAIN_URL}/c/${slug}/live` },
];
export const METHODS: [string, string][] = [['GET /chains', 'All chains'], ['GET /c/name', 'One chain: settings, height, newest hash'], ['GET /c/name/blocks?from=&to=', 'Raw blocks, each with its length in front'], ['GET /c/name/actions?from=', 'Only the blocks that have actions'], ['GET /c/name/live', 'Every new block as it is made'], ['POST /c/name/act', 'Send one signed action'], ['GET /engine.wasm', 'The engine that makes and checks the blocks']];
export const LIMITS: [string, string][] = [['Blocks in one answer', '2,000'], ['Actions in one block', '200'], ['Actions per person', 'the free actions a day in the settings of the chain']];
