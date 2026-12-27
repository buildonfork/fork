# Quantum-safe chains

From a set block on, every action and every block of a chain needs an ML-DSA-44 signature (FIPS 204), the type that SIMD-0759 proposes for Solana. Not audited. Only the chain is quantum-safe. The coin lives on Solana and is as safe as Solana.

## Keys

- A person is still a 32-byte address. Everything that belongs to somebody (names, crowns, blocks, fuel) belongs to that address and stays there.
- **New people** have no old key at all: `address = the first 29 bytes of sha256("fork key" | public key), then "-pq"`. An old signature is never good for an address with this ending. Without it, half of these addresses would also be valid Ed25519 keys, and a quantum computer could sign with them.
- **People from before** keep their address. Their old Ed25519 key signs one sentence, `fork: my new key is <sha256 of the new public key, hex>`. That is the certificate. It is good on every chain, and it is part of the backup, because the old key cannot be copied out of a browser.
- The public key (1,312 bytes) goes into a chain once, with a `keys` action. After that an action only carries the signature (2,420 bytes). An address gets one new key, for good: the first one counts, and from then on the old key is good for nothing.
- Why the new key is not made from the old one: whoever breaks the old key would then have the new one too.

## Bytes

An action is what it was, with something behind it:

| | 64 bytes of the old signature | message | behind it |
|---|---|---|---|
| before | Ed25519 | as always | nothing |
| from the switch on | zeros | as always | signature 2420 |
| `keys` 10, a new key | the certificate, or zeros for new people | data `10` | public key 1312, signature 2420 |
| `keys` 11, the switch | Fork's certificate | data `11` | public key 1312, signature 2420 |

What is signed: the message (it names the chain, the signer, the app and a number that only goes up). ML-DSA context: the 32 bytes of the signer's address, as in SIMD-0759.

A block ends with: nothing or `signature 2420` (Fork's server made it), `maker 32` or `maker 32, signature 2420` (a browser made it). What is signed: `fork: I made this block ` | chain id | block hash, with the maker's address as context. The hash of a block does not cover its own signature.

## Rules, checked by the engine in every browser

1. The switch is the first action of its block and comes from Fork's key. That block is block X. It names the key that signs the blocks of Fork's server.
2. A new chain has the fingerprint of that key in its settings (`quantum`), so it is part of the chain's id. Its first block brings the key.
3. From X on an old signature is refused, for actions and for blocks.
4. **One signature can cover a run.** Every block is signed when it is made, and goes out with its signature. A block names the hash of the one before it, so the signature of a block also covers all blocks before it. That is why a block may be kept without its own signature when it is empty and the next one is by the same maker. At most 63 in a row, then there has to be one. The newest block always has its signature. Without this rule the chains would grow by about 390 MB a day.
5. The first signature after the switch also covers every block from before.
6. Limits: 240,000 bytes of actions in a block, 20,000 keys on a chain.

## What it does not do

- Somebody who never comes back never gets a new key. Their address could be taken by whoever breaks their old key first.
- Signing in with a Solana wallet and burning $FORK are checked with Solana's signatures. They change when Solana changes.

## The code people save

`fork-` and then base58 of: `1, seed 32` for new people (the address follows from the key), or `2, seed 32, address 32, certificate 64` for people from before, and behind it a short checksum, so a wrong letter is noticed. The seed makes the whole key. Whoever has the code can act as this person on every chain, so the page says to keep it like a password. It never leaves the browser.

## Where it runs

- The engine checks with `solana-ml-dsa` 0.1.0 (Blueshift, MIT), the browser signs with `@noble/post-quantum` (Paul Miller, MIT), the server signs with the OpenSSL inside Node 24. Neither of the two libraries has been audited.
- Fork's own key is a seed in the data folder of the server. It never appears in the log or in an answer.
- `QUANTUM` in the server's settings says which old chains change over: `fork`, a list, or `all`. New chains always have it from block 0. There is no way back for a chain that has changed over.
