import LeanSVM.Input

/-!
# The Crown

One person holds it. Anybody else can take it.

Two accounts: the signer, and the state of the app. The state is 48 bytes:
the holder (32), the block it was taken in (8), how often it was taken (8).
The data of the action is one byte, `1`.
-/

namespace Crown
open LeanSVM

/-- wrong accounts, wrong size, wrong owner, not signed, not writable, or the count is full -/
abbrev BAD : UInt64 := 1
/-- you already hold it -/
abbrev ALREADY : UInt64 := 10

/-- The program. It reads and checks everything first, and writes only at the end. -/
def entrypoint (input : Ptr) : SolanaM Unit := do
  -- exactly two accounts, and not the same one twice
  let n ← rawLoadU64 input
  SolanaM.require (n == 2) BAD
  let signer := input + 8
  let d0 ← rawLoadU8 signer
  SolanaM.require (d0 == 0xFF) BAD
  let state ← AccountView.nextCursor signer
  let d1 ← rawLoadU8 state
  SolanaM.require (d1 == 0xFF) BAD
  -- the state has 48 bytes, so the action starts 10384 bytes after it
  let size ← rawLoadU64 (state + 80)
  SolanaM.require (size == 48) BAD
  let signed ← rawLoadU8 (signer + 1)
  SolanaM.require (signed == 1) BAD
  let writable ← rawLoadU8 (state + 2)
  SolanaM.require (writable == 1) BAD
  let len ← rawLoadU64 (state + 10384)
  SolanaM.require (len == 1) BAD
  let what ← rawLoadU8 (state + 10392)
  SolanaM.require (what == 1) BAD
  let ours ← pubkeyEq (state + 40) (state + 10393)
  SolanaM.require ours BAD
  -- the holder can't take it again
  let same ← pubkeyEq (state + 88) (signer + 8)
  SolanaM.require (!same) ALREADY
  let count ← rawLoadU64 (state + 128)
  SolanaM.require (count != 0xFFFFFFFFFFFFFFFF) BAD
  let k0 ← rawLoadU64 (signer + 8)
  let k1 ← rawLoadU64 (signer + 16)
  let k2 ← rawLoadU64 (signer + 24)
  let k3 ← rawLoadU64 (signer + 32)
  let clock ← stackAlloc 40
  let rc ← getClock clock
  SolanaM.require (rc == 0) BAD
  let block ← rawLoadU64 clock
  rawStoreU64 (state + 88) k0
  rawStoreU64 (state + 96) k1
  rawStoreU64 (state + 104) k2
  rawStoreU64 (state + 112) k3
  rawStoreU64 (state + 120) block
  rawStoreU64 (state + 128) (count + 1)

end Crown
