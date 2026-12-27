# $FORK holders: make blocks, vote

Holders of $FORK make the blocks of the chain `fork` in their browser, and vote. Every vote is written into a block. Nothing may break an old block: same bytes, same hash, same check. Coin: `5aXKxK2JM4cezktAzzwu6oSL1BtivLyJa1byCSeFfork` on Solana, 6 decimals, 1,000,000,000 coins, SPL Token. Need: at least 10,000 $FORK (`HOLD_MIN`), for both making blocks and voting. Making a block earns nothing.

## Block, second shape
Old layout, then optionally 96 more bytes at the end: `maker` (32, Ed25519 public key of the browser) + `signature` (64). No extra bytes = made by Fork's server.
- hash without a maker: as before. With a maker: `sha256(n 8 | time 8 | parent | sha256(txs) | receipts | state | maker)`.
- signature: Ed25519 by the maker over `utf8("fork: I made this block ") + chain id (32) + hash (32)`.
- check code 8 = "The signature of the maker is wrong."

## engine.wasm, the calls for this
- `copy(id) -> new id` a full copy of a chain's state (0 = no such chain). Free it with `drop_chain`.
- `make_by(id, time_ms: i64, p, len) -> 0|1` like `make`, but the bytes start with the 32 bytes of the maker, then the list `(u32 length + tx)*`. `out` = the block with 64 zero bytes where the signature goes (the last 64 bytes). It moves the chain on, so do it on a copy.
- `check` also proves the maker's signature.

## App 4: `vote` (chain/apps/vote.rs), on every chain, its state appears with the first vote action
Program and state address like the others: `sha256("fork app vote")`, `sha256("fork state vote")`. Transactions have the same fixed shape, data up to 127 bytes.
- open: `[4, 0] ends(i64 LE, unix seconds) choices(u8, 2..8) text(1..112 bytes utf8)`; text = `question|choice 1|choice 2|...`. The first signer who opens becomes the only one who can open. A new vote closes the one before. At most 32.
- vote: `[5] choice(u8, from 0) tag(16)`. One vote per tag. Voting again for something else moves the vote.
- errors: 40 no open vote, 41 this vote is over, 42 no such choice, 43 this vote is full, 44 only Fork can open a vote, 45 you already chose this.
- `tag` = first 16 bytes of `sha256("fork holder" + secret 32 + wallet 32)`. The same wallet always has the same tag, nobody can turn a tag back into a wallet. The engine counts one vote per tag; that the tag belongs to a real holder is checked by Fork's server.

## Server (only for chains in HOLDER_CHAINS, default `fork`)
`Info` has `holders: true` for those, plus `mint`, `min` (whole coins), `madeBy: {holders, fork}` (blocks), `online` (makers right now).

**Sign in** `POST /c/:slug/holder` `{wallet, key, at, sig, proof}` -> `{ok:true, tag(hex), amount(whole coins, number), until(ms)}`.
- `sig` = base64, the wallet signs this text (UTF-8, exactly):
```
buildonfork.com checks that you hold $FORK.

This is only a signature. It moves nothing and costs nothing.

Wallet: <wallet>
Browser key: <key>
Time: <new Date(at).toISOString()>
```
- `proof` = base64, the browser key signs `fork: my wallet is <wallet> <at>`.
- good for 7 days from `at`; `at` at most 5 minutes in the future. The browser keeps the sign in (localStorage `fork-holder`: `{wallet, key, at, sig, proof, tag, amount}`) and sends it again when the server forgot it (error code 401). The balance is read from Solana at sign in and again every 10 minutes while somebody is online. Too little: 403 with the numbers. Solana not reachable: 503.
- The wallet is never shown and never sent to other visitors.
- Env: `SOLANA_RPC` (comma separated list, first that works), `HOLD_MIN`, `MINT`.

**Take a seat** `GET /c/:slug/make?key=<key>&at=<ms>&sig=<base64url>`, server-sent events. sig = browser key over `fork: I am here to make blocks <slug> <at>`, at within 60 s. One wallet = one seat; the newest wins. Events: `hello` = Info, `seat` `{key, online}`, `block` = like /live, `turn` `{n, parent(hex), after(ms, time of the block before), ms(how long you have), actions:[base64]}`, `ok` `{n}` your block is in, `out` `{why, wait(ms)}` then the line ends: don't come back before `wait` is over.

**Hand in a block** `POST /c/:slug/block` body = the raw block bytes, `application/octet-stream` -> `{ok:true, n}` or 4xx `{error}`. Rules: your turn, in time, next number, right parent, `after < time <= now + 2 s`, exactly the actions you were given (only those that really fail may be missing), the engine gives the same result, signature right.

**More about turns.** `turn` also has `now` (server time): the block time counts from it, never from the device clock. A time that does not fit costs the turn, not the seat. Nobody gets the same block number twice, so with one bad maker the server steps in after 1 thrown turn. At most 60 actions in one maker's turn (200 when the server makes the block). An older window of the same wallet gets `out` with 10 minutes. `/make` without a sign in: 401. The first vote opens with the first visitor or maker.

**Turns.** Everyone online in a ring. A turn lasts 1500 ms. Late, wrong or gone: thrown away, the next one gets the same block number. After 3 thrown turns, or with nobody online, Fork's server makes the block. A wrong block: out for 10 minutes (by wallet). 3 late ones in a row: out, may come back at once. While makers are online the chain stays awake; after 10 minutes without actions it makes a block every 10 seconds.

`GET /c/:slug/makers` -> `{min, mint, online:[{key, name, made, since}], turn:{n, key, name, tries}|null, thrown:[{n, key, name, why, time, by}], top:[{key, name, made}], holders, fork}` (`by` = key who made it instead, '' = Fork's server; newest first, last 20; `top` 20).
`/live` also sends `turn` `{n, key, name}` and `thrown` `{n, key, name, why, time}`.
`GET /c/:slug/block/:n` -> `{n, time, hash, parent, maker(key or ''), name, actions(count), made(blocks by this maker so far)}`.

**Votes.** A vote goes through `POST /c/:slug/act` like every action. The server only takes it from a key that is signed in, with the right tag; `open` from nobody but itself. The server makes its own key and the secret for the tags at the first start. First vote: "Which app do we build next?" with The Island, The Arena, Chess, Trivia, open for 3 days.
`GET /c/:slug/votes` -> `[{n, text, choices, ends(ms), counts, voters, opened(block)}]`.

## Browser
`src/lib/wire.ts`: `Raw` has `maker: string` ('' = Fork's server) and `ok` covers the new hash; `KINDS` has `'vote'`; data `{open:1, ends, choices, text}` or `{choice, tag}`.
`src/lib/chains.ts`: `SBlock.maker`, `makerName(x, block)`: 'you', the claimed name, short key, or `Fork`.
```ts
// src/lib/holder.ts  (wallets: Wallet Standard by hand, no package; also window.solana as the old way)
export type Wallet = { name: string; icon: string; connect(): Promise<string>; signMessage(address: string, text: Uint8Array): Promise<Uint8Array> };
export type Holder = { wallet: string; key: string; at: number; sig: string; proof: string; tag: string; amount: number };
export function useWallets(): Wallet[]; export function useHolder(): Holder | null;
export function signIn(w: Wallet, slug?: string): Promise<Holder>;  // throws a plain sentence
export function signOut(): void;
export function again(slug?: string): Promise<Holder>;               // sends the kept sign in once more
// src/lib/maker.ts  (runs public/maker-worker.js, one per browser tab, survives page changes)
export type MakerState = { on: boolean; step: 'off'|'engine'|'blocks'|'wait'|'turn'|'out'; done: number; of: number; /** newest block this browser checked */ n: number; checked: number; made: number; lastMade: number; online: number; say: string; wrong?: { n: number; say: string } };
export function useMaker(): MakerState; export function startMaking(slug?: string): Promise<void>; export function stopMaking(): void;
export type Makers = { min: number; mint: string; online: { key: string; name: string; made: number; since: number }[]; turn: { n: number; key: string; name: string; tries: number } | null; thrown: { n: number; key: string; name: string; why: string; time: number; by: string }[]; top: { key: string; name: string; made: number }[]; holders: number; fork: number };
export function useMakers(slug: string): Makers | null;               // GET every 5 s, `turn` and `thrown` live
// src/lib/votes.ts
export type Poll = { n: number; question: string; choices: string[]; ends: number; opened: number; counts: number[]; voters: number; /** what this browser's holder chose, -1 */ mine: number; votes: Tx[] };
export function polls(x: Chain): Poll[];                              // counted from the blocks, newest first
export function vote(x: Chain, choice: number): Promise<number>;      // the block it went into
```

## Who does what
Blocks on the Fork chain are made by $FORK holders, in their browsers. Fork picks whose turn it is, checks every block, and makes it when nobody is there. Other browsers check every block after the server took it.
