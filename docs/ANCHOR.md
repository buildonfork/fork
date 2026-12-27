# Every chain, written into Solana

Once in a while the chain server sends one tiny transaction to Solana. It has one memo in it:

    fork anchor v1 <how many chains> <fingerprint>

The fingerprint covers the newest block of every chain at that moment. A block covers everything before it, so from then on nobody can change the history of a chain up to that block without it showing, Fork included.

## How it is made

- One leaf per chain, sorted by the id of the chain: `sha256("fork anchor leaf" + chain id + height as u64, little end first + block hash)`.
- Two neighbours make one: `sha256("fork anchor node" + left + right)`. One without a neighbour goes up as it is. What is left at the end is the fingerprint.
- `GET /anchor` says if it runs, which address writes, how often, and the newest transaction. `GET /anchor?chain=<slug>` gives the way from the block of one chain up to the fingerprint, or `null`.
- The check in the browser (`/check/<slug>`) works out the hash of that block itself, goes the way up, and looks the memo up on Solana. It does not take our word for it.

## What it costs

5,000 lamports each time (0.000005 SOL), for all chains together. Once an hour that is about 0.0036 SOL a month.

## Switching it on

It is off. It needs `ANCHOR=1` and a little SOL on the address that `GET /anchor` shows. The key was made by the server and lies in its data folder (`.fork/anchor/key`). `ANCHOR_EVERY` is the time between two in milliseconds, one hour if it is not set. When nothing changed since the last time, nothing is written.

## What it does not do

- It does not stop Fork from leaving an action out, or from stopping.
- Blocks that were made after the newest one that stands in Solana are not covered yet.
- It shows that a chain was changed. It does not repair it.

Tests: `node --test chain/anchor.test.mjs`, with `SOLANA_COPY=http://127.0.0.1:8899` also against the real memo program on a copy of Solana, and `npx vitest run tests/anchor.test.ts` for the browser's side.
