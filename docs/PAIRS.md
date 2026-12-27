# Chain Pairs

A coin that is paired with the coin of another chain instead of SOL. It gets its own chain, and other coins can be launched on that one, again and again. Built and opened on 27 December 2026.

## What it is

- **Pair:** $FORK, or the coin of any chain on Fork that has one. Coins of posts (Fork This) start with $FORK picked.
- **Pool:** a normal Raydium pool (CLMM, 1% fee, spacing 120). All 1,000,000,000 coins go in. The launcher puts in no money, only what Solana keeps for the accounts.
- **Start:** all coins together are worth 28 SOL, the same as at the start of a LaunchLab launch. Counted in the coin of the pair, the price goes up from there and back down to it, never lower: under the start there is nothing in the pool to pay a seller with. Counted in SOL it can fall further, when the pair falls.
- **Lock:** the coins lie in three positions of 50, 25 and 25 percent. All three are locked in Raydium's lock program ("Burn & Earn"). Nobody can take them out, not the launcher and not Fork.
- **Fees:** 1% of each trade in this pool. Raydium keeps 16 of 100 parts. The rest goes to whoever holds the three fee keys: the launcher (50), the launcher of the pair (25), Fork (25). No program of ours and no server is in between. Fees come in both coins of the pool.
- **Levels:** at most 4 under a coin that has graduated, at most 3 under one that is still on the launch curve.

## Why 4 levels

One Solana transaction has room for 1,232 bytes. A buy with SOL by a new wallet, measured on a local copy of Solana with the real programs:

| Levels | Bytes | All fees | Price impact of 1 SOL |
|---|---|---|---|
| 1 | 860 | 3.28% | 3.85% |
| 2 | 962 | 4.25% | 6.91% |
| 3 | 1,064 | 5.21% | 9.74% |
| 4 | 1,166 | 6.15% | 12.34% |
| 5 | 1,268, too big | | |

(27 December 2026, under $FORK. The first pool is $FORK against SOL and costs 2.31%.) A sell goes back the same way, so every coin above it is sold too.

The bytes only fit because each coin has a lookup table, made at its launch, and because the address of a coin always comes before the address of its pair. The browser makes keys until one fits.

## The launch

1. `POST /coin/prepare` with `pair: "<slug>"`. The server fixes the start price and who gets the fees, and answers with it.
2. The browser makes four transactions and the wallet signs them together, once: `coin` and `table`, then `pool` (pool and all three positions in one, so nobody can get in between), then `lock`.
3. The browser also signs, with the key of the coin, the line that goes into the chain of the pair. Then `POST /coin/pair` with all of it.
4. From here the server sends them and looks at Solana (`src/lib/pair-send.ts`), and the open page does the same. A signed transaction only counts once, so doing it twice does no harm. After a restart the server goes on where it was.
5. When all are in, the server reads everything from Solana and compares it (`checkLaunch` in `src/lib/pair-check.ts`): number of coins, nobody can make more, the pool, how much is in each position, the lock, who holds the fee keys. Only then the chain starts.
6. The launch is written into the chain of the pair as a normal action, a name signed by the coin itself. The engine did not change for this.

If the lock does not get in, the coin is on Raydium with an open pool and gets no chain. The person signs only the lock again (`lockPair`).

The server holds no key and no money. It could refuse to start a chain, but it can't take a pool or the fees.

## One source

`src/lib/pair-tx.ts`, `pair-trade.ts`, `pair-check.ts` and `pair-send.ts` are used by the site. The server uses the same code in `chain/lib/pair-kit.mjs`, made by `node tools/pair-kit.mjs`. A test says when it is old.

## The switch

`PAIRS` on the chain server:

- not set: nobody can launch with a pair, and the site shows nothing of it. Coins that are there go on.
- addresses of wallets, with commas: only those can launch. The page for them is `/launch?try=pairs`.
- `1`: open for everybody.

## The second way, not in use

A launch curve on Raydium LaunchLab that is paid in $FORK. The transaction is ready (`pair` in `src/lib/launchlab.ts`), and it works on a local copy where the test adds $FORK as a pair. On the real Solana only Raydium can add it. `curveOf($FORK)` is the address where it would show up. The server part (checking such a launch, starting its chain) is not written.

## Tests

    node tests/holders/solana-copy.mjs        a local copy of Solana, nothing is ever sent to the real one
    LOCAL_PAIRS=1 npx vitest run --silent=false tests/pairs-local.test.ts           levels, buying, selling
    LOCAL_PAIRS=1 FORK_COPY=<dir> npx vitest run tests/pairs-server-local.test.ts   the server: restarts, two at once, fakes, a missing lock
    LOCAL_PAIRS=1 npx vitest run --silent=false tests/pairs-cost-local.test.ts      what a launch costs on the real Solana
    node tests/pairs/stand.mjs --posts, then node tests/pairs/browser.mjs <dir>     the site in Edge
