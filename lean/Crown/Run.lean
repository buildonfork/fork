import Crown.Proofs

/-! What the program does with any input at all. Lean checks it, so nobody has to read it. -/

namespace Crown
open LeanSVM

/-! ### Reading the program one line at a time -/

theorem load64 (p : Ptr) (f : UInt64 → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (rawLoadU64 p) f s = f (s.readU64 p) s := rfl
theorem load8 (p : Ptr) (f : UInt8 → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (rawLoadU8 p) f s = f (s.readU8 p) s := rfl
theorem store (p : Ptr) (v : UInt64) (f : Unit → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (rawStoreU64 p v) f s = f () (s.writeU64 p v) := rfl
theorem storeLast (p : Ptr) (v : UInt64) (s : SvmState) : rawStoreU64 p v s = .ok () (s.writeU64 p v) := rfl
theorem goOn (e : UInt64) (f : Unit → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (SolanaM.require true e) f s = f () s := rfl
theorem stopHere (e : UInt64) (f : Unit → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (SolanaM.require false e) f s = .err e s := rfl
theorem same (p q : Ptr) (f : Bool → SolanaM Unit) (s : SvmState) :
    SolanaM.bind (pubkeyEq p q) f s = f (decide (keyAt s p = keyAt s q)) s := by
  unfold SolanaM.bind; rw [pubkeyEq_run]
theorem second (f : Ptr → SolanaM Unit) (s : SvmState) (h : s.readU8 (IN + 8) = 0xFF) :
    SolanaM.bind (AccountView.nextCursor (IN + 8)) f s = f (stateAt s) s := by
  unfold SolanaM.bind; rw [AccountView.nextCursor_exact, ite_eq_left (show s.mem (IN + 8) = ABI.nonDupMarker from h)]; rfl

/-- What the program answers, and the memory it leaves, for every input. -/
theorem run (s : SvmState) (h : Real s) : entrypoint IN s =
    if wellFormed s then
      if (app s).holder = who s then .err ALREADY s
      else if (app s).count = 0xFFFFFFFFFFFFFFFF then .err BAD s
      else .ok () (taken s)
    else .err BAD s := by
  unfold entrypoint
  simp only [Bind.bind]
  rw [load64]
  by_cases c1 : s.readU64 IN = 2
  case neg => rw [ite_eq_right (fun w => c1 w.1), beq_false_of_ne c1, stopHere]
  rw [c1, beq_self_eq_true, goOn, load8]
  by_cases c2 : s.readU8 (IN + 8) = 0xFF
  case neg => rw [ite_eq_right (fun w => c2 w.2.1), beq_false_of_ne c2, stopHere]
  rw [c2, beq_self_eq_true, goOn, second _ _ c2, load8]
  by_cases c3 : s.readU8 (stateAt s) = 0xFF
  case neg => rw [ite_eq_right (fun w => c3 w.2.2.1), beq_false_of_ne c3, stopHere]
  rw [c3, beq_self_eq_true, goOn, load64]
  by_cases c4 : s.readU64 (stateAt s + 80) = 48
  case neg => rw [ite_eq_right (fun w => c4 w.2.2.2.1), beq_false_of_ne c4, stopHere]
  rw [c4, beq_self_eq_true, goOn, load8, show (IN + 8 + 1 : UInt64) = IN + 9 from rfl]
  by_cases c5 : s.readU8 (IN + 9) = 1
  case neg => rw [ite_eq_right (fun w => c5 w.2.2.2.2.1), beq_false_of_ne c5, stopHere]
  rw [c5, beq_self_eq_true, goOn, load8]
  by_cases c6 : s.readU8 (stateAt s + 2) = 1
  case neg => rw [ite_eq_right (fun w => c6 w.2.2.2.2.2.1), beq_false_of_ne c6, stopHere]
  rw [c6, beq_self_eq_true, goOn, load64]
  by_cases c7 : s.readU64 (stateAt s + 10384) = 1
  case neg => rw [ite_eq_right (fun w => c7 w.2.2.2.2.2.2.1), beq_false_of_ne c7, stopHere]
  rw [c7, beq_self_eq_true, goOn, load8]
  by_cases c8 : s.readU8 (stateAt s + 10392) = 1
  case neg => rw [ite_eq_right (fun w => c8 w.2.2.2.2.2.2.2.1), beq_false_of_ne c8, stopHere]
  rw [c8, beq_self_eq_true, goOn, same]
  by_cases c9 : keyAt s (stateAt s + 40) = keyAt s (stateAt s + 10393)
  case neg => rw [ite_eq_right (fun w => c9 w.2.2.2.2.2.2.2.2), decide_eq_false c9, stopHere]
  rw [ite_eq_left ⟨c1, c2, c3, c4, c5, c6, c7, c8, c9⟩, decide_eq_true c9, goOn, same,
    show (IN + 8 + 8 : UInt64) = IN + 16 from rfl]
  by_cases c10 : keyAt s (stateAt s + 88) = keyAt s (IN + 16)
  case pos => rw [ite_eq_left (show (app s).holder = who s from c10), decide_eq_true c10]; rfl
  rw [ite_eq_right (show ¬(app s).holder = who s from c10), decide_eq_false c10, Bool.not_false, goOn, load64]
  by_cases c11 : s.readU64 (stateAt s + 128) = 0xFFFFFFFFFFFFFFFF
  case pos => rw [ite_eq_left (show (app s).count = _ from c11), c11]; rfl
  rw [ite_eq_right (show ¬(app s).count = _ from c11), bne_iff_ne.mpr c11, goOn, load64, load64, load64, load64]
  obtain ⟨k1, k2⟩ := clock_run s h.stack
  have a1 : ∀ f : Ptr → SolanaM Unit, SolanaM.bind (stackAlloc 40) f s = f BUF { s with stackSp := BUF } := by
    intro f; unfold SolanaM.bind stackAlloc; rw [k1]
  have a2 : ∀ f : UInt64 → SolanaM Unit,
      SolanaM.bind (getClock BUF) f { s with stackSp := BUF } = f 0 (clocked s) := by
    intro f; unfold SolanaM.bind getClock; rw [k2]
  rw [a1, a2, beq_self_eq_true, goOn, load64, clocked_slot, store, store, store, store, store, storeLast]
  rfl

end Crown
