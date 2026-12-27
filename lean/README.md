# The Crown, in Lean

The Crown is the first app on every Fork chain. One person holds it, and anybody else can take it.
This folder has the same app written in [Lean](https://lean-lang.org), with proofs of its rules that Lean checks,
and the Solana program that [lean-svm](https://github.com/aeyakovenko/lean-svm) makes from it.

**Live chains still run the Rust Crown** ([`chain/apps/crown.rs`](../chain/apps/crown.rs)). Nothing here is used by a live chain.

## What to read

- [`Crown/Program.lean`](Crown/Program.lean): the app, one page.
- [`Crown/Words.lean`](Crown/Words.lean): what the words in the rules mean. Nothing in it is proven, so read it with care.
- [`Crown/Rules.lean`](Crown/Rules.lean): the six rules.

Lean checks the other files, so nobody has to read them.

## What is proven

For every input that Solana could hand to the program (the first account has at most 10 MiB of data, Solana's own limit):

1. The crown only moves to somebody who signed for it.
2. When it moves, the new holder and the block are right, and the count is exactly one higher. No other byte of the accounts changes.
3. Taking it when you already have it is refused with error 10, and only that gives error 10.
4. A refused action changes nothing.
5. The count can't run over and start again at zero.
6. For any list of actions: the holder is the last person whose action worked, and the count went up by exactly the number of actions that worked.

[`Crown/NotEmpty.lean`](Crown/NotEmpty.lean) shows with real memories that each of these cases happens, so no rule is true only because nothing ever works.
There is no `sorry` and no axiom of our own. [`AXIOMS.txt`](AXIOMS.txt) lists what every theorem rests on: only Lean's three standard axioms (`propext`, `Classical.choice`, `Quot.sound`).

## What is not proven

- **The compiled file.** The rules are about `Crown/Program.lean`. That `crown.so` does the same is tested, not proven.
- **The model.** The proofs use lean-svm's description of Solana's memory and clock. If the real one differs, the proofs don't cover it.
- **The signature.** Solana's engine checks it and writes a 1 into the input. The proofs start from that 1.
- **Everything around the app:** Fork's engine, server, website and the other apps, and how much computing an action needs.

lean-svm says it is for research and has had no independent audit. This folder has had none either.

## What is tested

`crown.so` is an sBPF v3 program, and Fork's live engine only takes v0. So it ran in a separate local build of the engine with v3 switched on, next to the Rust Crown.
Both gave the same result, the same error number and the same bytes in every account, for:

- all 496 Crown actions in the blocks of Fork's 35 public chains up to the afternoon of 27 December 2026. The state on the chains was the same too. A refused action is not in a block, so these are all actions that worked.
- 104,000 made up ones: wrong accounts, wrong sizes, wrong owners, missing signatures, full counts, the same account twice, and long random data.

They don't use the same amount of computing: 221 to 233 units for taking the crown in Lean, 213 to 220 in Rust. A block writes that number down, so a chain can't swap one for the other without a new rule.

## Check it yourself

You need [elan](https://github.com/leanprover/elan), Lean's installer. It fetches the right Lean version by itself.

```sh
cd lean
lake build                                    # checks every proof, a few minutes
lake env lean Crown/Axioms.lean               # prints the axioms, and fails if there is another one
```

To make the program again from the source (this builds lean-svm's compiler first, which takes a while):

```sh
lake build LeanSVM.Compiler.Driver
lake env lean --run Compile.lean new.so
shasum -a 256 crown.so new.so                 # both must be the same
```

SHA-256 of `crown.so`: `fbd3b37d10991f9e3413232a72f4b2259a8b2bcb7d5a79345abefc4616d7c2d7`

Lean 4.36.0, lean-svm at commit `1a4c54d199420d9f3b61c9b57f90c24f9d2d43bd`. Same license as the rest of Fork, Apache 2.0.
