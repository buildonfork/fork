# Layer 2: a coin on its own chain

A coin moves from Solana onto its own Fork chain, people send it there, and it comes back. **Test coins only.** No real coin moves before an outside security check and the owner's "go live".

## What runs

- **Programs:** Hyperlane's official ones, byte for byte the files that run on Solana today (`chain/l2/*.so`: mailbox, multisig ISM, collateral = the lock, synthetic = the coin on the chain, noop), and Solana's own token programs. Nothing in them is changed.
- **Engine:** `chain/engine/src/world.rs`. A new kind of action, `solana`, has a whole Solana transaction behind it. The message is Solana's own format (old or "0", no address tables). Who signs is proven by the quantum-safe signature of the action, so the places of the old signatures stay empty. The payer has to be the signer of the action. Extra signers (a new account, the number of a message) are one-time addresses: `sha256("fork one-time key", person, number, i)`.
- **Two chains in the test:** `test-solana` is a copy of Solana on our server (the lock and the coin live there), `test-coin` is the coin's own chain. Both are Fork chains, so every browser can check both.
- **Signers:** three programs, each with its own key. Each one does every block of both chains again and signs a message only when its own copy has it. Two of three are needed. Hyperlane's security program checks that, on both sides. After the set-up nobody can change the signers, the lock or the coin, Fork included. **In this test Fork runs all three, on its own server.** So together they are still Fork. For real coins they have to be other people.
- **Nobody trusts the carrier:** Fork's server only carries messages. Anybody could.

## The bytes

`Action` (docs/CHAIN-API.md) with app `solana`: data = `20` + sha256(transaction), behind the message the transaction (at most 1,232 bytes), then the signature (2,420). `21` instead of `20`: Fork opens the programs once, the list is `address 32, sha256 of the file 32`, again and again. The files come from `/file/<sha256>`.

Engine calls: `world(id)` = accounts u32, bytes u64, list of programs. `account(id, address)` = lamports u64, executable u8, owner 32, data. `owned(id, program)` = addresses, 32 bytes each.

`src/lib/layer.ts` builds and reads all of it, for the site and the server (`chain/lib/layer-kit.mjs` is made from it by `tools/pair-kit.mjs`).

## The server

`GET /l2?who=<address>`: what the page shows. All amounts are text, in base units (6 places).

```
{ on: true, coin: { name, ticker, mint, places: 6 },
  solana: { slug: "test-solana", id }, chain: { slug: "test-coin", id },
  locked: "…",            // in the lock on the Solana side
  supply: "…",            // coins on the chain
  coming: "…", going: "…", // on the way to the chain, on the way back. locked = supply + coming + going, always
  match: true,
  paused: false,          // new deposits are stopped. Taking coins back always works
  limit: { most: "…", toChain: "…", toSolana: "…" },  // a day, and used today
  need: 2, resting: false, // the signers only run while somebody moves coins, and a minute after
  signers: [{ address: "0x…", seen: 1766870000000, up: true }],
  mine: { solana: "…", chain: "…", got: false },   // only with who. got: this person had test coins today
  moves: [{ side: "solana" | "chain", nonce, from, to, amount, n, time, signed: 0..3, done: 0 | block, doneAt: 0 | time }] } // the newest 20, newest first, with who only theirs. side = where it started
```
`{ on: false }` when it is closed.

`POST /l2/coins {who}`: 1,000 test coins on the Solana side, once a day for a person. Answers `{n}`.
Everything else is an action: `POST /c/test-solana/act` or `/c/test-coin/act` with `{tx, link}` like every other action. Only two kinds of transactions are taken from people: `give` and `move` of `src/lib/layer.ts`.

`POST /rpc/<slug>`: the chain answers like a Solana network (JSON-RPC), so Solana's official explorer can open it. Read only.
