# How the pieces fit

A stranger opens buildonfork.com, uses a chain that really runs, and checks every block in their own browser. No invented people or numbers. What is not built yet is called "in development". Holders make blocks and vote only on the chain `fork`: see `docs/HOLDERS.md`. Fuel: `docs/FUEL.md`. New apps: `docs/BUILD.md`.

## The pieces

| Piece | Where |
|---|---|
| Engine: Solana's engine (our patched copy, `engine-test/solana/vendor`) plus our block rules, one file `chain/engine.wasm` | `chain/engine/` (Rust) |
| Apps that run on the chain: real Solana programs, `.so` | `chain/apps/` |
| Server that makes the blocks with that same wasm file and keeps them on disk | `chain/server.mjs` |
| The site's only data source | `src/lib/chains.ts` |
| The browser check: a worker that runs the same `engine.wasm` | `src/lib/checker.ts`, `public/check-worker.js` |

## Engine ABI (wasm, numbers in, numbers out, little endian)

`take(len)->ptr`, `give(ptr,len)`, `out_ptr()`, `out_len()`, `err_ptr()`, `err_len()`.

- `open(cfg_ptr,len)->u32 id` new chain from its settings (UTF-8 JSON bytes, hashed as they are). 0 = refused.
- `fork(id,cfg_ptr,len)->u32 id` new chain that starts from the state chain `id` has now. The old one goes on unchanged.
- `drop_chain(id)`.
- `chain_id(id)` writes 32 bytes to out.
- `make(id, time_ms: i64, txs_ptr, len)->u32` txs = repeated `u32 length + bytes`. Tries each one alone first and leaves out what fails. The finished block is in out.
- `why()` after `make`: JSON list in out, one entry per tx given in: `{"ok":true}` or `{"ok":false,"error":"text"}`.
- `check(id, block_ptr, len)->u32` does the whole block again. 0 = right, 1 shape, 2 order, 3 parent, 4 hash, 5 receipts, 6 state, 7 an action that must not be in there.
- `read(id, app: u32)->u32` raw state of an app in out (0 crown, 1 wall, 2 names). 0 = ok.
- `copy(id)->u32` a full copy of a chain's state, 0 = no such chain. Free it with `drop_chain`.
- `make_by(id, time_ms: i64, ptr, len)->u32` like `make`, but the bytes start with the maker's 32 byte key. Out = the block with 64 zero bytes at the end, where the signature goes. It moves the chain on, so do it on a copy.
- `check` answers 8 when the signature of the maker is wrong.

- `make` moves a time that is older than the last block up to the last block's time, and `check` answers 2 for such a block. A block that `check` refuses leaves the chain as it was. At most 4096 actions in a block.
- `fork` only works when `parent.block` and `parent.hash` (hex) in the settings are the newest block of chain `id`. `open` refuses settings with a parent. `colors` 2 to 254, settings at most 16 KB.
- `make`, `chain_id` and `read` answer 1 when there is no such chain. After any refusal the reason is in err.

Settings JSON, keys in this order: `{"v":1,"slug","name","ticker","message","by","born","blockTime","free","apps":["crown","wall","names"],"colors":8,"parent":null|{"slug","block","hash"}}`. `by` is the starter's address (base58), `born` is ms.

- chain id = sha256("fork chain v1" + settings bytes). For a fork: sha256("fork from" + parent block hash + settings bytes).
- There is no block 0. The first block is 1 and its parent is the chain id. A fork's first own block is parent.block + 1 and its parent is the fork's chain id.
- Block bytes: `n u64, time_ms i64, parent 32, receipts 32, state 32, hash 32, count u32, then count x (u32 length + tx bytes)`.
- A block made by a holder has 96 more bytes at the end: `maker 32, signature 64`. Without them, Fork's server made it.
- hash = sha256(n, time, parent, sha256(all of length+tx), receipts, state), and with a maker also the maker's key at the end. The signature is Ed25519 over `fork: I made this block ` + chain id + hash. 

## One action = one normal signed Solana transaction (legacy, one signer, one instruction)

- Accounts: `[signer (writable, signer), app state (writable), app program]`. Program id = sha256("fork app " + name), state address = sha256("fork state " + name), name in `crown`, `wall`, `names`. Same on every chain.
- The 32 bytes where Solana has the recent block hash: first 24 bytes = first 24 of the chain id, last 8 = a number (u64) that must be higher than the signer's last one. Use Date.now() * 1000 + counter. So nothing can be played twice or on another chain.
- Exact bytes (nothing else is accepted, 203 + data): `1, signature 64, 1,0,1, 3, signer 32, state address 32, program id 32, chain id first 24, number u64, 1, 2, 2,0,1, data length u8, data`. The signature is over everything after the signature.
- Free actions: `free` per key and UTC day, counted by the engine and part of the state. Before each action the engine sets the signer's lamports to a fixed amount, so nobody needs a coin. No value anywhere.
- Instruction data: crown `[1]` = take it (fails if you hold it). wall `[2, x, y, c]`, x and y 0..63, c below `colors` (fails if the tile already has that color). names `[3, text a-z 0-9 -, 2 to 16 long]` (one name per key, each name once).
- App state: crown `holder 32, since_block u64, takes u64`. wall `colors u8, 7 zero bytes, paints u64, 4096 x tile (255 = original picture)`. names `count u64, 1024 x (key 32, length u8, name 16)`.
- Real `.so` files, built from `chain/apps/*.rs`. The block number comes from the clock sysvar.

## HTTP (chain/server.mjs, local http://127.0.0.1:4700)

CORS open. JSON unless it says raw. Errors: `{"error":"plain sentence"}` with a 4xx.

- `GET /health` `{ok, version, started, chains, blocks, actions}`
- `GET /chains` list of `Info`; `GET /c/:slug` one `Info`
- `Info = {slug,name,ticker,message,by,born,blockTime,free,apps,colors,parent,id(hex),settings(the exact JSON text),height,hash,lastTime,status:"live"|"asleep",people,today,actions,about,pic,links}`. people = different keys ever, today = keys since midnight UTC. Counted from the blocks, never typed in.
- `GET /c/:slug/blocks?from=&to=` raw, one after the other, each `u32 length + block`. At most 2000.
- `GET /c/:slug/actions?from=` raw, only blocks that have actions, all of them from that number on.
- `GET /c/:slug/live` server-sent events: `hello` = Info, `block` = base64 of the block bytes.
- `POST /c/:slug/act` body `{"tx": base64}` answers `{n}` (the block it went into) once it is in a block, or an error.
- `POST /chains` body `{name, slug, ticker, message, about, blockTime:1|2|5, free, pic, links, by, sig, parent?:{slug, block}}` answers `Info`. Limits per visitor. `sig` = base64 Ed25519 signature by `by` over `fork: start a chain ` + JSON of [slug, name, message, by], so nobody can start a chain in somebody else's name.
- `GET /engine.wasm` raw, with its sha256 as ETag.
- A chain falls asleep one minute after the last visitor leaves, and also ten minutes after the last action or new visitor, even if a page is still open. The next action or new visitor wakes it at once. While it sleeps there are no blocks.

### More about the server

- `/health` also has `ready` (false while the files are being checked again after a start; everything else but `/engine.wasm` answers 503 then), `engine` (sha256 of the wasm) and `broken` (`{slug: reason}` for chains that are not served). `started` is ms.
- `parent.block` in `POST /chains` may be left out: the newest block. That is instant. An older block is done again from the first one, so it takes longer on a long chain. A fork can only leave a block the parent made itself; for an earlier one, fork the parent's parent. `POST /chains` answers 201.
- `height` of a fork counts on from its parent: parent.block + its own blocks. `/blocks` and `/actions` only hand over a chain's own blocks (first = parent.block + 1). `actions`, `people`, `today` count its own blocks too.
- `/blocks` stops at 8 MB, `/actions` at 4 MB. If `/actions` has more, the header `x-next` is the block to go on from.
- Only a new `/live` or an action wakes a chain. Reading does not, and neither does a `/live` that reconnects by itself (it sends `Last-Event-ID`).
- `GET /chains?slim` is the list without `pic`, for asking again and again.
- A chain that cannot be served is in `broken`, everything else goes on.
- Names, slugs, tickers and claimed names that contain official, solana or raydium, or are fork or admin (also with look-alike letters), are refused. Nobody can claim the name `you`.
- An older block can be at most 200,000 blocks from the start of its line to fork from it.
- `links` keys: `website`, `x`, `telegram`, `discord`. `pic` = packArt text (`#rrggbb` 1 to 16 times, `:`, 4096 hex digits). An act body may have at most 2 KB, a new chain 16 KB.
- There are limits per visitor: 429 when it is too much. The numbers are in the docs on the site.
- `checkChain(slug, {onProgress, onEngine, onLive, signal, tamper})` in `src/lib/checker.ts`. It always starts at the first block of the whole line. `onLive` = go on with every new block after the result.

### $FORK holders (only on `fork`)

Every rule and text: `docs/HOLDERS.md`.

- `Info` of `fork` also has `holders: true`, `mint`, `min` (whole coins), `madeBy: {holders, fork}` (blocks) and `online` (makers right now).
- `POST /c/:slug/holder` `{wallet, key, at, sig, proof}` signs a holder in for 7 days. Answers `{ok, tag, amount, until}`. 403 = too few coins, 503 = Solana can't be reached. The wallet is never handed to anybody.
- `GET /c/:slug/make?key=&at=&sig=` takes a seat (server-sent events: `hello`, `seat`, `block`, `turn`, `ok`, `out`). One wallet, one seat.
- `POST /c/:slug/block` raw block bytes, hands in the block of your turn. A turn lasts 1500 ms.
- `GET /c/:slug/makers` who is there, whose turn it is, the last 20 blocks that were thrown away and why, the 20 keys with the most blocks, and how many blocks holders and Fork made.
- `GET /c/:slug/block/:n` one block as JSON: `{n, time, hash, parent, maker, name, actions, made}`. `maker` is '' when Fork's server made it. Works on every chain. The picture of a block is made from it.
- `GET /c/:slug/votes` all votes with counts. Voting itself goes through `POST /c/:slug/act`; the server only takes a vote from a signed in key with the right tag.
- `Info.engines` `{on, upTo, actions, bad?: {n, time}}`: up to which block Firedancer got the same as our engine, see FIREDANCER.md. `/live` sends the same as `engines` when it changes. A chain with `bad` answers 503 to every action.
- `/live` also sends `turn` `{n, key, name}` and `thrown` `{n, key, name, why, time}`.

### Fuel (only on `fork`)

$FORK is the gas of its own chain: 100 $FORK burned on Solana = 1 action after the free ones. Every byte: `docs/FUEL.md`.

- `Info` has `gas: {mint, price, decimals, burned, burns} | null`. `price` and `burned` are base units as strings.
- `GET /c/:slug/fuel?key=` `{left, actions, burned}` of one browser key.
- `GET /c/:slug/burn?wallet=` `{account, amount, all, blockhash, until}`: what a wallet needs for the burn.
- `GET /c/:slug/lost?wallet=` `{burns: [{sig, time}]}`: burns that are not in a block yet.
- `POST /c/:slug/burn` `{sig}` hands in a finished burn. `{state: "wait", say}`, or `{state: "done", n, key, amount, actions}`, or 4xx with a plain sentence. No sign in.
- In the blocks it is the app `fuel`, done by the engine itself: `[6]` sets the gas once, `[7]` adds fuel and holds the signature of the burn. The same burn never counts twice.
- Pages: `/fuel` (`src/ui/fuel.tsx`), what other pages show (`src/ui/fuel-parts.tsx`), docs chapter `/docs#fuel`.

### A coin with its chain

The person's own wallet launches a coin on Raydium LaunchLab, then the server starts its chain.

- `Info` has `coin: {mint, pool, wallet} | null`: the coin on Solana, its LaunchLab pool and the wallet that launched it.
- `POST /coin/prepare` `{mint, wallet, slug, name, ticker, about, links, image}` keeps the texts and the picture (base64 of a square JPEG, PNG or WebP, at most 200 KB) and holds the slug for 15 minutes. Answers `{uri, slug, until}`.
- `GET /coin/:mint.json` the data file the coin points to: `{name, symbol, description, image, external_url, website, twitter, telegram, extensions, chain}`, only what was given. The picture is at `/coin/:mint.png`, `.jpg` or `.webp`.
- `POST /coin/start` `{mint, ...the signed body of POST /chains}`. The server reads the pool on Solana by itself. 425 = Solana does not show the coin yet, 403 = wrong fee setting, creator or coin, 409 = the slug is taken, send another one. The same mint again: 200 with the same chain.
- `GET /coin/:mint` `{state: "waiting" | "live", slug}` or 404.
- `src/lib/coin.ts` has the numbers (`COIN`), `raydiumLink(mint)`, `launchCoin`, `waitingCoin` and `finishCoin`.

The picture of a block is at `/c/:slug/block/:n/opengraph-image` on the site (1200 x 630, PNG), drawn from the hash by `src/ui/block-card.ts`.

## src/lib/chains.ts (what pages may use)

Everything reads from memory and answers at once. What is not there yet is fetched, and `useLive()` draws the component again when it arrives.

- `useLive()` hook, `net(): 'wait' | 'on' | 'off'`, `begin()`, `retry()`. `useChain(slug): Chain | 'wait' | null` is in `src/ui/kit.tsx`.
- `Chain` = Info plus `mine?: boolean`; `apps: string[]` are ids like `crown-fork`.
- `allChains()`, `chain(slug)`, `app(id)`, `TEMPLATES`, `STARS`, `templateInfo(t)`, `isStar(t)`, `READY: Template[]` (crown, wall), `soon(t): boolean` (island, arena and the small ones are in development).
- `height(x)`, `firstOwn(x)`, `block(x,n)`, `lastBlocks(x,k)`, `txs(x,n)`, `findTx(x,id)`, `timeOf(x,n)`, `childrenOf(x)`, `events()`, `ranking()` (people today, then actions), `now()`.
- `Tx = {id (signature, base58), n, i, from (address), who (claimed name, "you" or short address), app, kind, say, data}`. `SBlock = {n,time,parent,receipts,state,hash,txs: Tx[],raw: Uint8Array, maker}`. `makerName(x, block)` is 'you', a claimed name, a short key, or `Fork`.
- `myKey(): Promise<string>` address of the key in this browser (WebCrypto Ed25519, cannot be copied out, kept in IndexedDB). `doAct(x,{app,kind,say,data}): Promise<number>` throws with a plain sentence.
- `startChain(form): Promise<Chain>`.
- `num, ago, clock, cut, pct`.

### Quantum-safe signatures (every chain)

The bytes and the rules are in `docs/QUANTUM.md`. In short:

- `Info.quantum` = `{since, keys, by}`: the block of the switch (0 = from the start), how many keys the chain knows, and the address that signs for Fork's server. Missing = the chain has not changed over yet.
- `POST /c/:slug/act` body `{tx, link?}` or only `{link}`. `link` is the `keys` action that brings the public key. It has to carry a LOWER number than the action it comes with. An act body may have 12 KB. A page that signs the old way gets 403 `Fork has new, quantum-safe signatures. Reload the page and try again.`
- Every other signature of a person (`sig`, `proof`: starting a chain, a holder's sign in, a seat, fuel, orders) is base64 of `certificate 64 | public key 1312 | signature 2420`, the ML-DSA context is the address. Somebody who never brought a new key anywhere may still send the 64 bytes of the old one.
- `POST /c/:slug/make` body `{key, at, sig}` does what `GET` did: the new signature is too long for an address.
- Live line: `quantum` (the chain changed over) and `seal` `{n, seal}` (a signature that came after its block). A list of blocks leaves out signatures of empty blocks that a later block covers. `/c/:slug/block/:n` answers `seal` and `sealedBy`.
