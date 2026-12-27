# A test stand for $FORK holders

`node tests/holders/stand.mjs` starts a pretend Solana (port 4790), the chain server (4700) and the site (4620). Ctrl C stops all of it.

The first start copies the first 5,979 blocks of the real `fork` into `test-data`. Nothing is ever sent to the live server.

- `--fresh` copy again, `--no-site` without the site, `--port 4701` another port for the chain server.
- Every wallet holds 50,000 pretend $FORK. Change it: `curl 127.0.0.1:4790/set -d '{"wallet":"<address>","amount":5}'`.
- A signed in page with Playwright: `await context.addInitScript({ path: 'tests/holders/wallet.js' })`, then sign in and pick "Test wallet". It makes a new throwaway key each time.
- Five browsers at once: `node tests/holders/five.mjs`. It needs Microsoft Edge and the WebKit of Playwright.
