![Fork: one road that splits in two under a full moon](docs/banner.jpg)

# Fork

A launchpad for Solana coins where every coin gets its own small blockchain.

[buildonfork.com](https://buildonfork.com) · [x.com/BuildonFork](https://x.com/BuildonFork)

The coin stays on Solana. Its chain is where people do things together: take a crown, paint a wall, claim a name.

## How it works

1. You launch a coin on Raydium LaunchLab with your own wallet. Fork's server sees it on Solana and starts a chain for it. You can also start a chain without a coin.
2. Everything people do is a signed action. It has the message of a normal Solana transaction, and since block 73,345 of the chain `fork` a quantum-safe signature (ML-DSA-44, FIPS 204). Every new block has one too, and the page of each chain shows since which block. Only the chains have it: the coins are on Solana, with Solana's signatures. It is not audited. How it works: [docs/QUANTUM.md](docs/QUANTUM.md).
3. The blocks run on one file, `chain/engine.wasm`. It uses Solana's open source engine (Agave, Apache 2.0), with small changes so that a browser gives the same answer as a server.
4. The server (`chain/server.mjs`) makes the blocks, keeps them on disk and hands them out.
5. On the chain `fork`, people who hold $FORK make blocks in their browser. The server hands out the turns and checks every block.
6. Any browser can load the same engine and run every block again from the first one (`public/line.js`, `src/lib/checker.ts`).
7. Every action in an app is run a second time by Firedancer, another engine for the same rules, from its official open source release. If the two get different results, that chain takes no new actions. What is compared and what isn't: [docs/FIREDANCER.md](docs/FIREDANCER.md).
8. Holders of $FORK can burn coins on Solana to pay for more actions on the chain `fork`, after the free ones of the day.
9. The apps are Solana programs written in Rust (`chain/apps`). New ones can join the running chain `fork` through a block (`chain/builds`): people send ideas, Fork picks one, AI writes the app, Fork checks it, anybody can try it at [buildonfork.com/build](https://buildonfork.com/build), and holders vote.
10. Fork This (`chain/lib/tweets.mjs`, `chain/lib/bot.mjs`): reply "fork this @ForkThisBot" under a post on X, or paste its link at [buildonfork.com/this](https://buildonfork.com/this), and the post gets its own chain. Block 1 carries the fingerprint of the post, not its words. An AI picks the name and the two sides, and refuses hate, private people and minors.
11. Chain Pairs (`chain/lib/pairs.mjs`, `src/lib/pair-tx.ts`): a coin can be paired with the coin of another chain instead of SOL. All of it goes into a Raydium pool that is locked, and the new coin gets its own chain. Other coins can be launched on that one too, up to 4 levels. How it works: [docs/PAIRS.md](docs/PAIRS.md).
12. Layer 2, a test ([buildonfork.com/layer2](https://buildonfork.com/layer2)): a test coin without a value moves onto its own chain and back, with Hyperlane's official programs, unchanged. The engine runs whole Solana transactions for it. Three signers each run every block again, and two have to agree (`chain/signer.mjs`, `chain/lib/layer.mjs`). In this test the Solana side is a copy on Fork's server, and Fork runs all three signers. No real coin moves. How it works: [docs/LAYER2.md](docs/LAYER2.md).
13. Every chain answers like a Solana network at `POST /rpc/<chain>`, read only, so Solana's explorer can open it (`chain/lib/rpc.mjs`).

## Run it on your computer

You need Node.js 24.8 or newer. It was tested with Node 26 on a Mac and Node 24 on Linux.

```
npm ci
PRICES=0 node chain/server.mjs
```

The server listens on http://127.0.0.1:4700 and starts with one empty chain called `fork`. It keeps its data in `chain/data`. Then, in a second window:

```
NEXT_PUBLIC_CHAIN_URL=http://127.0.0.1:4700 npm run dev
```

Open http://localhost:4620. Signing in with a wallet, burning and launching use the real Solana, also from your computer.

To try voting and new apps without a real wallet, stop the server and start the test server instead. It comes with a pretend Solana and 12 test holders:

```
node chain/tools/stand.mjs
```

Tests:

```
npx tsc --noEmit
npx vitest run
cd chain && node --test server.test.mjs quantum.test.mjs layer.test.mjs rpc.test.mjs anchor.test.mjs holders.test.mjs builds.test.mjs witness.test.mjs
```

A few tests in `tests/` need a local copy of Solana (surfpool) or a running test server. They are skipped without it.

## Check the engine

The SHA-256 of `chain/engine.wasm` in this repository is

```
0146fee9f2b8d92ef50774ad1aedcc3230db79f5ac9e501fcf5bf447a739819b
```

Check it with `shasum -a 256 chain/engine.wasm`. The live server names its own at https://chain.buildonfork.com/health, under `engine`.

To build it yourself you need Rust 1.100.1 and a Mac or Linux:

```
rustup target add wasm32-unknown-unknown
rustup component add llvm-tools
OUT=my-engine.wasm chain/build.sh engine
node chain/engine/test.mjs
```

Your file is `chain/my-engine.wasm`. It can have another SHA-256: Rust writes folder names of your computer into it. The last command tests the file that is in the repository.

## Still in development

- Hard forks: splitting a coin launched on Fork into two.
- The Island and The Arena.
- Blocks made by holders, and new apps, on other chains than `fork`.
- Writing a fingerprint of all chains into Solana. The code is here ([docs/ANCHOR.md](docs/ANCHOR.md)), but it is not switched on.
- Layer 2 with real coins. That needs signers who are not Fork, and a security check from outside.
- Launching an app from an idea without Fork's hand. Today Fork picks the idea, checks the app and opens the vote.

## Good to know

- Fork's server hands out the turns, makes the blocks of all other chains, and makes the blocks of `fork` when nobody is there.
- The check in your browser proves that the blocks follow the rules. It cannot prove that the server left no action out.
- The code is unaudited.
- Nothing on a Fork chain has a price, and no real coin ever moves onto one. A coin on Solana can lose all its value, and burned coins are gone forever.
- The questions in `chain/lib/quiz.json` are samples. The live site uses others.

More: [docs/LAYER2.md](docs/LAYER2.md), [docs/ANCHOR.md](docs/ANCHOR.md), [docs/CHAIN-API.md](docs/CHAIN-API.md), [docs/HOLDERS.md](docs/HOLDERS.md), [docs/FUEL.md](docs/FUEL.md), [docs/BUILD.md](docs/BUILD.md), [docs/PAIRS.md](docs/PAIRS.md), [docs/QUANTUM.md](docs/QUANTUM.md).

## License

The code is open source under the [Apache License 2.0](LICENSE). The name Fork, the logo and the banner are not part of that. Work of others in this repository is named in [NOTICE](NOTICE).

Not affiliated with Solana, Anza or Raydium.
