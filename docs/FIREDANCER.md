# Two engines

Every action in an app is run twice: by our engine (`chain/engine`, built on Agave's program runtime) and by Firedancer, an engine for the same rules that other people wrote from scratch in C. If both get the same, the block says so. If not, the chain stops taking actions.

## What runs

- Firedancer, release **v26.11.5**, commit `7494543f23f9ec307441fddc3eb5d98a00fd1366`, from [its official repository](https://github.com/firedancer-io/firedancer). Apache 2.0, its LICENSE and NOTICE lie next to the program in our image (`/firedancer`).
- `chain/firedancer/fork_witness.c` is ours. It is compiled inside that source and only hands over the input and gives back what came out. Loading the program, checking it and running it is Firedancer's own code: `fd_solfuzz_pb_instr_ctx_create` of its conformance harness prepares the accounts, `fd_execute_instr` runs the instruction.
- Firedancer's code is not changed. The linker puts six small functions of ours in front of its own ones, and none of them has to do with running programs: three say "one memory node" where a host hides how its memory is laid out, and three ask for less memory, because the harness makes room for a whole Solana and an action of ours has six small accounts.
- `chain/Dockerfile` builds it. Only this part: `docker build --target firedancer chain`.

## What is compared

For every action, in the order of the block, both get the same program, the same accounts, the same clock and the same input. Then:

1. Did it work? If it was refused: is the reason the same?
2. How much computing it took, to the unit.
3. Every log line of the four old apps (Crown, Wall, Names, votes).
4. Every byte the app has saved, after the block.

2 and 3 are checked against the fingerprint `receipts` that is already in the block: it is calculated once more from what Firedancer said. So nobody can say later that something else was compared.

Firedancer starts with what an app has saved before the first block of a chain and then carries on **its own** results from block to block. It never gets our result as its input. A fork begins with what its parent had at that block.

## What is not compared

- Our own rules around the apps: signatures, free actions, fuel, which app a chain has, how blocks hang together. The check in the browser does these again, with our engine.
- Actions that run no app: adding fuel, and adding or pausing an app.
- Old actions that were refused. They are not in the blocks, so nobody can run them again. Since this check is live, refused ones are compared too.
- Both engines run on Fork's server. Whoever wants to be sure takes the blocks and does it at home, see below.

## What it found

27 December 2026, before this check went live:

- **All 1,106 actions of apps on all 52 chains: the same.** 155,804 blocks. Also 8,100 made-up actions of the old apps, right, wrong and senseless ones, and more than 5,000 actions of 450 apps that try to break an engine.
- **One mistake in our engine, corrected the same day.** When an app starts, register 2 holds the address of its input. Our engine is WebAssembly, where `usize` has 32 bits, and one place in Agave's runtime puts that address through a `usize` (`instruction_data_offset as usize`). So our engine lost the upper half of it: `0x5110` instead of `0x400005110`. Firedancer has it right, and so has Solana. No app on any chain read register 2 at the start, so nothing that happened was different: all 158,155 blocks up to then come out byte for byte the same with the corrected engine. The change is in our copy of `solana-program-runtime`, `src/serialization.rs` and `src/vm.rs`.

## In the server

`chain/lib/witness.mjs`. A finished block is handed over and the chain goes on at once, it never waits. Firedancer runs in a process of its own with a lower priority.

- **waiting**: Firedancer has not looked at this block yet, it is not running, or it did not get through it. Nothing is ever called agreed because of a missing answer.
- **agreed**: everything above is the same, for this block and every one before it.
- **differs**: the chain takes no new actions, its page says so, `/health` lists it under `engines.stopped`, and the log has `THE TWO ENGINES DO NOT AGREE`. A restart does not change that. The owner lets it go on with `WITNESS_GO=<chain>:<block>`, and then the same block is looked at again.

Each time Firedancer starts, it first has to get a known action right, refuse one for the right reason, and we have to notice a result that was made wrong on purpose. Before that it sees no real block. If it stops, it starts again. What is agreed is kept in `.fork/witness.json`. A new version of the program looks at every block again from the first one.

| Setting | |
|---|---|
| `WITNESS_BIN` | the program, `/firedancer/fork_witness`. Not there: every block waits |
| `WITNESS_GO` | `chain:block`, chains that may go on after a difference |

`GET /c/{name}` has `engines: {on, upTo, actions, bad?}`, and the live line sends the same as the event `engines`.

## Do it yourself

On Linux, in the folder of this repository:

```sh
docker build --target firedancer -t fork-firedancer chain
docker create --name fd fork-firedancer && docker cp fd:/out ./firedancer && docker rm fd
node chain/engine/tests/live.mjs get ./blocks                                     # every public block
node chain/engine/tests/witness.mjs ./firedancer/fork_witness real ./blocks       # every action, twice
node chain/engine/tests/witness.mjs ./firedancer/fork_witness random              # right, wrong and senseless ones
node chain/engine/tests/witness.mjs ./firedancer/fork_witness lies                # wrong results, crashes, restarts
WITNESS_BIN=$PWD/firedancer/fork_witness node --test chain/witness.test.mjs       # with the whole server
```
