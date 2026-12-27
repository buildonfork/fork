# Fuel: every coin is the gas of its own chain (first only `fork`)

A holder burns the coin on Solana from their own wallet, the chain checks the burn (right coin, finalized, never twice) and adds fuel to that person's key. Fuel pays for actions after the free daily ones. The free ones stay. Everyone can check every burn. Never burn real coins in a test.

## Numbers
- 100 $FORK = 1 action (`price` = 100,000,000 base units, 6 decimals). Stands in a block, cannot change later.
- Burned amounts are base units (u64). In JSON they are strings. Fuel left over from a burn that is no multiple of the price stays on the key.
- First the free actions of the day are used, then fuel. A refused action costs nothing.
- Fuel has no price, cannot be moved, sold or turned back. It belongs to the browser key: whoever clears the browser's data loses it. The page says so before the burn.
- The page offers 1,000 / 5,000 / 10,000 and an own amount: whole multiples of 100, at least 100, at most 100,000 per burn.

## In the blocks: app `fuel`
Same fixed transaction shape as every action. program = `sha256("fork app fuel")`, state = `sha256("fork state fuel")`. The engine does it itself (no .so). Signed by Fork's server key: the admin of the vote app, or without votes the signer of `gas`.
- `gas`: `[6] mint(32) price(u64 LE)` = 41 bytes. Once per chain. Says which coin is the gas of this chain.
- `fuel`: `[7] key(32) amount(u64 LE) burn(64)` = 105 bytes. `burn` = signature of the Solana transaction. The same burn a second time is refused by the engine in every block, whoever makes it.
Fuel actions do not use up free actions. Old blocks keep their fingerprints: the state of fuel appears with `gas`.
Engine call: `fuel(id, p, 32) -> 0|1`, the bytes are a key; `out` = mint 32 | price u64 | total u64 | burns u64 | left u64 (base units left on that key). 1 = this chain has no gas.

## The burn on Solana
One ordinary transaction, signed and paid by the wallet (Solana's own fee, about 0.000005 SOL, more if the wallet adds a tip):
1. SPL Token `BurnChecked` (program `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`): data `[15] amount(u64 LE) [6]`, accounts token account (w), mint (w), wallet (signer).
2. Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), account wallet (signer), text exactly: `buildonfork.com fuel <slug> <chain id, 64 hex> <browser key>`.
Legacy message, keys in this order: wallet, token account, mint, Token program, Memo program; header 1,0,2. A wallet may add other instructions (tips, guards): allowed.
**A right burn:** finalized, `err` null, first signature = the one asked for, that signature fits the message, exactly one instruction of the Token program that burns (8 or 15) and its mint is the gas of this chain, amount > 0, exactly one Memo with our words, chain id of this chain, a valid key. Programs and accounts must stand in the transaction itself, not in a lookup table. Everything else is refused with a plain sentence. Server and browser read the raw bytes (`encoding: base64`) themselves and do not trust anybody's reading of it.

## Server
`Info` has `gas: {mint, price, decimals, burned, burns} | null` (`price`, `burned` base units as strings, `burns` a number).
- `GET /c/:slug/fuel?key=` -> `{left, actions, burned}`: base units left (string), whole actions left, burned for this key so far (string).
- `GET /c/:slug/burn?wallet=` -> `{account, amount, all, blockhash, until}`: the token account with the most coins (`''` if none), its amount and that of all accounts together (strings), a fresh blockhash and its last block height.
- `GET /c/:slug/lost?wallet=` -> `{burns: [{sig, time}]}`: burns of this wallet for this chain that are not in a block yet (from the newest 50 transactions of its token accounts). For a page that was closed too early.
- `POST /c/:slug/burn {sig}` -> `{state: "wait", say}` (Solana has no finished transaction with it yet: ask again every 2 s, give up after 3 minutes) | `{state: "done", n, key, amount, actions}` (in block n; also if it was counted before) | 4xx `{error}`. Needs no sign in: the words in the burn say who gets the fuel.
Envs: `FUEL_CHAINS` (default `fork`), `FUEL_COINS` (100), `SOLANA_RPC` as before.

## Browser
- Asks Solana itself, not through us: `NEXT_PUBLIC_SOLANA_RPC` (comma list), default `https://solana-rpc.publicnode.com,https://solana.publicnode.com,https://solana-mainnet.gateway.tatum.io`. What nobody answers is shown as "could not be checked", never as right.
- `src/lib/burn.ts`: `fuelWords`, `buildBurn({wallet, account, mint, amount, blockhash, words}): Uint8Array` (unsigned transaction), `readBurn(raw: Uint8Array): {sig, wallet, mint, amount, words} | null`, `checkBurn(x, act): Promise<{ok: true} | {ok: false, why} | {ok: null, why}>` (null = could not ask), `solanaLink(sig)` = `https://explorer.solana.com/tx/<sig>`.
- `src/lib/fuel.ts`: `useFuel(x): {left, actions, burned} | null`, `burn(x, wallet, coins, onStep): Promise<{n, actions}>`, `pendingBurns()`, `resume(x, sig)`. The signature is kept in localStorage from the moment the wallet gives it until it is in a block, and is taken up again on the next visit.
- `navigator.storage.persist()` is asked once before a burn.

## Good to know
Burned coins are gone forever. Fuel only works here. The burn is public, so people can see which wallet fueled a key. Fork's server sees the burn first and writes it into a block. It could be late or leave one out, but it cannot invent one without every browser check seeing it.
