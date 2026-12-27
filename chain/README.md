# The chain server

Makes the blocks of every Fork chain with `engine.wasm`, keeps them on disk and hands them out. The browser check runs the same file. Every address and every byte: `docs/CHAIN-API.md`.

```
node server.mjs          # http://127.0.0.1:4700
node --test server.test.mjs
```

| Setting | What |
|---|---|
| `PORT`, `HOST` | 4700 and 127.0.0.1. The Docker image listens on 0.0.0.0 |
| `DATA_DIR` | `chain/data`. The Docker image uses `/data`: attach the volume there |
| `TRUST_PROXY=1` | the visitor's address is the last one in X-Forwarded-For. Only behind a proxy |
| `PRICES=0` | no prices: Discover and the charts stay empty. |
| `BUILD_CHAINS` | `fork`: the chains where new apps can come in. Only holder chains |
| `LIVE_WAIT` | milliseconds from a won vote to the block with the app: 600000. Shorter only for tests |
| `BUILDS_DIR` | where the finished apps are: `builds/out` |
| `START_ORDERS` | a file with orders for new apps. Each one is done once, `after` seconds after the start. |
| `HIDE=slug,slug` | these chains answer 404. Their files stay |
| `RUN_AS` | a user number the server becomes before it opens a port |

One folder per chain in `DATA_DIR`: `settings.json` (the exact text the chain id is made from), `page.json` (about, picture, links), `blocks.bin` (length and block, only ever added to). At start every block is done again. A half-written last block is cut off and kept as `blocks.bin.cut-<time>`. A chain with a wrong block is not served and is named in `/health` under `broken`.

Run only one server on a data folder.

## New apps

How new apps come in: `docs/BUILD.md`. `DATA_DIR/files` holds every file of every app, named by its SHA-256: never delete one, a chain whose app misses a file is not served. `DATA_DIR/builds/builds.json` holds ideas, reports and the way of each app. `lib/quiz.json` holds five sample questions, not the ones of the live site.

```
node tools/build.mjs <DATA_DIR> show        # Fork's commands: ideas, try, vote, pause, put-in ... all commands are at the top of the file
node tools/stand.mjs                        # a test server on 4700 with 12 test holders and all apps up to try
node --test builds.test.mjs
```
