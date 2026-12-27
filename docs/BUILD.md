# A chain takes in new apps

How the pieces fit, byte by byte. People send ideas and try apps at buildonfork.com/build. Holders of $FORK vote there.

## Words
- **App**: a program (`app.so`, a real Solana program), a page (`page.html`), its source text and a card (`card.json`).
- **Fingerprint**: SHA-256 of the bytes of a file, 32 bytes, in JSON as 64 hex letters. Every file is named by it.
- **App id** = `sha256(fingerprint of the program | fingerprint of the card)`. The card holds the fingerprints of the page and the source, so the id stands for everything. A changed page is a new app with a new vote.
- **Fork's key**: the key on the server (`holders.key`) that opens votes and adds fuel.

## The card (`card.json`, at most 4096 bytes, hashed exactly as it is)
```json
{"v":1,"slug":"tug-of-war","name":"Tug of war","by":"Fork","idea":"the idea in the person's own words, at most 280 letters","about":"one plain sentence","rules":["at most 6 plain sentences"],"size":4096,"page":"<fingerprint or null>","source":"<fingerprint>","says":{"1":"pulled the rope"},"no":{"3":"You already picked a team today."},"height":{"phone":560,"wide":560},"keeper":null,"try":[]}
```
- `slug` `[a-z][a-z0-9-]{1,23}`, never one of crown, wall, names, vote, fuel, apps, island, arena.
- `says`: first byte of an action (decimal) to what people read after a name: "mia pulled the rope". `no`: the number an app fails with to a plain sentence.
- `keeper`: null, or the name of a job in `chain/lib/keepers.mjs`. Only Fork's own apps have one.
- `try`: actions of Fork's key on the test chain: `[{"day":0,"data":"<hex>"},{"day":1,"data":"<hex>"}]`. Day 0 is right after the app came in.
- `page` null: the site draws this app itself (only `ballot`).

## Engine (`chain/engine`)
`apps` is a part of the engine itself, not a program, like `fuel`. Program address `sha256("fork app apps")`, state address `sha256("fork state apps")`. Only Fork's key: the admin of `fuel`, else the admin of `vote`, else the signer of the first `apps` action. Same fixed transaction shape as every action. Does not use up free actions. Its fingerprint leaves appear with the first new app, so every older block keeps its fingerprint.

- **add** `[8] program(32) card(32) size(u32) vote(u16) n(u8) name(n bytes) by(rest)`. `name` 1 to 24, `by` 1 to 30 bytes, printable ASCII, no space at the ends. `vote` = number of the poll in `ballot`, 0 = put in by Fork without a vote. The state of the app starts as `size` zero bytes.
- **pause** `[9] app id(32) on(u8: 1 stops, 0 goes on)`. No new action in a paused app. Everybody sees it in a block.
- A new app has the program address `sha256("fork app " | app id)` and the state address `sha256("fork state " | app id)` (raw bytes). Actions in it have the same shape as always: `[signer, state, program]`, 1 to 127 bytes of data.
- Same app twice on a chain: refused. Forks of a chain keep its apps and their state.

**Limits**: program 65,536 bytes, state 1 to 131,072 bytes, 64 new apps per chain, 100,000 compute units per action in a new app, 4,000,000 units of new apps in one block (actions that fail count too; the rest gets "The block is full. Try again." and the old apps go on), no log lines of its own.

**What the engine itself stops, whatever was checked before:**
- After every action of a new app: its state has the same owner, size and lamports and is not executable. Otherwise the action fails and nothing has changed.
- A program is only taken in if it loads, is verified, is sBPF v0 like our four apps, and can only reach these system calls: `sol_get_clock_sysvar`, `sol_memcpy_`, `sol_memmove_`, `sol_memset_`, `sol_memcmp_`, `sol_sha256`, `abort`. Every instruction is looked at.
- Nothing an app does may make the engine itself fall over (a wasm trap).
- An `apps` action only works in a block made by Fork's server. With a maker (`make_by`) it is left out, and a block of a holder that has one anyway is wrong (7).
- For a new app the signer is read-only, and it cannot call other programs.
- Its reasons: a crash is "The app made a mistake, so nothing has changed." A forbidden change of an account is "The app did something an app may not do, so nothing has changed."

**Calls**
- `file(p, len) -> 0|1` keeps a program in memory under its fingerprint, out = the 32 bytes. 1 = too big.
- `look(p, len) -> 0|1` would this program be taken in? 1 = no, the plain reason is in err.
- `apps(id) -> 0|1` out = for every new app, in the order they came: `id 32 | program 32 | card 32 | size u32 | vote u16 | paused u8 | block u64 | n u8 | name | b u8 | by`.
- `read(id, 16 + i)` raw state of the i-th new app.
- `check` answers **9** when a block adds an app whose program is not in memory; out = the 32 byte fingerprint that is missing, the chain is as it was, and the same block can be checked again after `file`. `make` leaves such an action out: "The program of this app is missing."
- An app that fails with number k: the reason is exactly `The app refused this action. (k)`. The site turns k into the sentence in the card. (The old apps keep their sentences.) Too much computing: `The app did not finish in time.` Paused: `This app is paused.`
- Sentence for 9: "The program of an app is missing, or it is not the one the block names."

## Files on disk
`chain/builds/<slug>/` holds `app.rs`, `page.html`, `meta.json` (the card without fingerprints). `node chain/builds/make.mjs [slug]` compiles with platform-tools v1.59 and writes `chain/builds/out/<slug>/{app.so,app.rs,page.html,card.json}`. `out/` is committed: those exact files are what goes live, and they are made on a Mac (macOS and Linux do not give the same bytes). `chain/builds/kit/entry.rs` is what every program starts from.

## Server (`chain/server.mjs`, `chain/lib/`)
`BUILD_CHAINS` (default `fork`, only chains of `HOLDER_CHAINS`): where apps can come in.
- Files that are live or were live are kept in `DATA/files/<fingerprint>` before the block is made, and never deleted. The engine gets all of them before the chains load. A chain whose file is missing or wrong is not served, with that reason.
- `GET /file/<fingerprint>` the raw bytes (live files and files of builds), `application/octet-stream`, `content-disposition: attachment`, immutable. This address never serves HTML.
- `Info.added` = `[{i, id, slug, name, by, program, card, size, vote, block, paused}]`, left out when there is none. The slug comes from the card.
- `GET /c/:slug/app/:id/state` (id = 64 hex or the app's slug) raw state bytes, headers `x-block`, `x-time` (ms of the newest block), exposed to browsers.
- `POST /c/:slug/act` takes actions of new apps on every chain that has them. Actions of `apps` and polls opened in `ballot` only come from the server itself. A vote in `ballot` needs a signed in holder with the right tag.
- A block that adds an app is always made by Fork's server, never handed to a holder's browser.
- An app that makes trouble is paused with the next block, and everything else goes on.
- `GET /builds` = `{min: {voters: 10}, ideas: [Idea], apps: [Build]}`; `POST /ideas` `{text, by}` -> `{id, state: "new"}` (3 a day per visitor, 1 to 280 letters, no links, `by` = X name `[A-Za-z0-9_]{1,15}` or ''), `GET /ideas/:id` for the sender; `POST /report` `{app, why}` (at most 280 letters, 5 a day).
- `Idea = {id, text, by, at, state: "new"|"open"|"building"|"no", app?}`. Only `open` and `building` are in `/builds`. Nobody sees a new one before Fork looked at it.
- `Build = {slug, name, by, idea, about, rules, id, program, card, page, source, size, state: "building"|"try"|"vote"|"won"|"lost"|"live", paused, times: {idea, built, try, vote, won, live}, poll: {n, opened(block), ends, yes, no, voters}|null, at: ms it goes live|null, block|null, chain}`. Only real times. What did not happen yet is missing.
- **The way of an app:** Fork puts it up to try -> Fork opens a poll -> at the end at least 10 wallets and more yes than no: `won`, else `lost` -> after a won vote it goes live by itself after a countdown of 10 minutes (`LIVE_WAIT` for tests).
- `pause` works in every state. In a vote or in the countdown nobody can vote and nothing goes live until `go-on`. A paused app is paused on every chain that has it, forks too. `times` can have `lost`. An idea leaves `ideas` as soon as its app is in `apps`. The files are kept in `DATA/files` from `try` on, so later files in `builds/out` never change an app people vote on. Without a number of hours a vote is open for 48.
- An app with a keeper (and `ballot`) is closed to everybody else until its state is no longer all zeros, "This app opens in a moment. Try again." `ballot` takes no votes on chains whose holders do not sign in.
- **Fork's commands:** `node chain/tools/build.mjs <data dir> ideas|show|open-idea <id>|no-idea <id>|try <slug>|vote <slug> [hours]|pause <slug>|go-on <slug>|put-in <slug>|reports`. Also `build-idea <id> <slug>` (we are building this idea as that app) and `reports`. It only works on the computer the server runs on.

## `ballot`, the second vote app (`chain/builds/ballot/app.rs`)
Comes in as a new app, put in by Fork (vote 0), before the first poll. The first vote app (`chain/apps/vote.rs`) stays as it is.
- State: `keeper 32 | count u32 | 4 spare | 64 x poll | 4096 x row` = 86,056 bytes. Poll = `subject 32 (app id) | opened u64 | ends i64 | yes u32 | no u32 | number u32 | 4 spare` (64 bytes). Row = `number u16 (low half of the poll's number) | choice u8 | used u8 | tag 16` (20 bytes).
- open `[1] subject(32) ends(i64, unix seconds)`: poll number = count + 1, in place `(number - 1) % 64`. Only the keeper opens. Refused while the poll in that place is still going.
- the keeper: while nobody is set, `[1]` with 40 zero bytes (subject and `ends` 0) only makes the signer the keeper and opens nothing (count stays 0). Every other `open` before that fails with 2. The server puts this action into the same block as `add`, right behind it. With a keeper, the same bytes fail with 2 for others and 1 for the keeper.
- vote `[2] number(u32) choice(u8, 1 yes, 0 no) tag(16)`. One vote per tag and poll, voting again moves it. Look at all 32 rows from the home row on, never stop early: rows of polls that are gone count as empty.
- numbers it fails with: 2 only Fork opens a vote, 3 there is no such vote, 4 this vote is over, 5 you already chose this, 6 this vote is full, 7 too many votes at once.

## Browser
- `public/line.js`: before a block is checked, files of `add` actions are fetched from `/file/<fingerprint>` (program, card, page, source), each compared with its fingerprint, the card's name and `by` with the action, and the program handed to the engine. A missing or wrong file is wrong with code 9 and a sentence that says which one. Same for `maker-worker.js`.
- `src/lib/wire.ts`: `KINDS` has `'apps'`; an action in a new app has kind `'new'` and data `{program, hex}`; `apps` data `{add: 1, program, card, size, vote, name, by}` or `{pause: 0|1, id}`.
- `src/lib/added.ts`: `Added` (one row of `Info.added` plus its card), `addedOf(x)`, `useAppState(x, id): {state: Uint8Array, block, time} | null` (asks again when a block had an action in that app), `actIn(x, id, data): Promise<number>`, `namesFor(x, id)`.
- `src/lib/builds.ts`: `useBuilds()`, `sendIdea(text, by)`, `myIdeas()`, `report(app, why)`, `voteFor(build, yes)`, `myVote(build)`.
- `src/lib/try.ts` + `public/try-worker.js`: `openTry(build): Promise<Try>`, `Try = {on(f), state, block, time, players: 3, player, as(i), act(data), nextDay(), close()}`. The real `engine.wasm` in a worker, a chain that only exists in this tab, the real program, three test people, a block right after every action.
- An app that is live has the page `/apps/<slug>-<chain>`.

## The locked box (`src/ui/box.tsx`, `src/lib/box.ts`)
`<iframe sandbox="allow-scripts" srcdoc=...>` and nothing else. The site checks the fingerprint of `page.html`, then puts in front of it: a `<meta>` Content Security Policy (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types default`), our two fonts and colors, and a small script that gives the page exactly this:
```js
fork.onState((s) => …)   // s = { state: Uint8Array, block, time /* ms of the newest block */, you /* short name */, names: { "<key hex>": "mia" }, left /* free actions today */, test /* true on the test chain */ }
await fork.act([1, 2])   // -> { ok, say, block }
```
- **You** in the state: the site replaces your own 32 byte key by 32 bytes of `0xFF` before the page gets it. `fork.YOU` is that text in hex.
- At most 10 actions a minute. The first action of an app: our own dialog says in plain words what is about to happen. When the free actions are used up, our dialog asks every single time before fuel is spent.
- Only messages from this frame count. A second `load` of the frame: it is removed, and we say so.
- Above it, drawn by us: name, "Idea by …" ("says they are @…" when it is an X name somebody typed), "Written by AI", Report, and "Fork apps never ask for your wallet words."

- The script in front of the page also takes away what a page does not need, like the clipboard and `history`.
- `fork.act` needs a press of the visitor shortly before it, also on the test chain. One action at a time.
- Fork looks at every app before it goes live.

A page is one HTML file, at most 200 KB, no outside address of any kind. Use `var(--page) --surface --dark --ink --on-ink --soft --moon --line`, `var(--sans)`, `var(--mono)`, corners 2 px, `prefers-reduced-motion`. `--moon` only for what is yours or just changed. It has to work at 320 px wide.

## Who does what
Holders type an idea, AI writes the app, holders vote, and it goes live on their chain. Fork picks the first ideas by hand, checks every app before it goes live and can pause it.
