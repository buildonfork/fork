import Crown.Program

/-!
# The words of the rules

What the names in `Crown/Rules.lean` mean. A call is the memory that Solana hands to the program,
before the program runs. Nothing here is proven, so read it with care.
-/

namespace Crown
open LeanSVM

/-- where Solana puts the input of a program -/
abbrev IN : UInt64 := 0x400000000

/-- 32 bytes, read as four numbers -/
structure Key where
  a : UInt64
  b : UInt64
  c : UInt64
  d : UInt64
  deriving DecidableEq

/-- what the app remembers -/
structure App where
  holder : Key
  block : UInt64
  count : UInt64
  deriving DecidableEq

def keyAt (s : SvmState) (p : Ptr) : Key :=
  ⟨s.readU64 p, s.readU64 (p + 8), s.readU64 (p + 16), s.readU64 (p + 24)⟩

/-- where the second account starts: after the first one, its data and 10240 spare bytes, at a multiple of 8 -/
def stateAt (s : SvmState) : Ptr := IN + 8 + ((s.readU64 (IN + 88) + 10343) &&& 0xFFFFFFFFFFFFFFF8)

/-- who sends the action: the address of the first account -/
def who (s : SvmState) : Key := keyAt s (IN + 16)
/-- did that person sign? Solana checked the signature and wrote a 1 here -/
def signed (s : SvmState) : Prop := s.readU8 (IN + 9) = 1
/-- the 48 bytes of the app -/
def app (s : SvmState) : App :=
  ⟨keyAt s (stateAt s + 88), s.readU64 (stateAt s + 120), s.readU64 (stateAt s + 128)⟩

/-- the right accounts, the right size, the right owner, signed, writable, and the one byte `1` -/
def wellFormed (s : SvmState) : Prop :=
  s.readU64 IN = 2 ∧ s.readU8 (IN + 8) = 0xFF ∧ s.readU8 (stateAt s) = 0xFF ∧
  s.readU64 (stateAt s + 80) = 48 ∧ signed s ∧ s.readU8 (stateAt s + 2) = 1 ∧
  s.readU64 (stateAt s + 10384) = 1 ∧ s.readU8 (stateAt s + 10392) = 1 ∧
  keyAt s (stateAt s + 40) = keyAt s (stateAt s + 10393)

instance (s : SvmState) : Decidable (wellFormed s) := by unfold wellFormed signed; infer_instance

/-- What we assume about Solana's input: the data of the first account is at most 10 MiB,
    which is Solana's own limit, and the program starts with an empty stack. -/
structure Real (s : SvmState) : Prop where
  small : (s.readU64 (IN + 88)).toNat ≤ 10485760
  stack : s.stackSp = 0x200001000

/-- the number the program answers with. 0 = it worked -/
def code (s : SvmState) : UInt64 := (SolanaM.runEntry (entrypoint IN) s).1
/-- the memory after the program ran -/
def ran (s : SvmState) : SvmState := (SolanaM.runEntry (entrypoint IN) s).2
def worked (s : SvmState) : Prop := code s = 0

instance (s : SvmState) : Decidable (worked s) := inferInstanceAs (Decidable (code s = 0))

/-- What the chain keeps: the new state if it worked. If not, Solana throws away what the program did. -/
def next (s : SvmState) : App := if worked s then app (ran s) else app s

/-- A list of calls, one after the other: each one starts with the state that the one before it left. -/
inductive History : App → List SvmState → App → Prop where
  | none (a : App) : History a [] a
  | then_ {s : SvmState} {rest : List SvmState} {z : App} :
      Real s → History (next s) rest z → History (app s) (s :: rest) z

end Crown
