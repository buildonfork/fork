import Crown.After

/-!
# The six rules of The Crown

This page and `Crown/Program.lean` are what a person has to read. `Crown/Words.lean` says what the words mean.
`s` is any memory that Solana could hand to the program, with any accounts and any data in it.
-/

namespace Crown
open LeanSVM

/-- **1.** The crown only moves to somebody who signed for it. -/
theorem only_to_a_signer {s : SvmState} (h : Real s) (moved : (next s).holder ≠ (app s).holder) :
    signed s ∧ (next s).holder = who s := by
  rcases all h with ⟨w, f, -, -, r⟩ | ⟨w, -⟩
  · refine ⟨f.2.2.2.2.1, ?_⟩
    unfold next; rw [ite_eq_left w, r, taken_app h]
  · exact absurd (by unfold next; rw [ite_eq_right w]) moved

/-- **2.** When it moves, all three things are right: the new holder, the block, and the count is exactly one higher.
    Nothing else in the memory of the accounts changes. -/
theorem all_three_right {s : SvmState} (h : Real s) (w : worked s) :
    (next s).holder = who s ∧ (next s).block = s.slot ∧ (next s).count.toNat = (app s).count.toNat + 1 ∧
    ∀ a, IN ≤ a → (a.toNat < (stateAt s).toNat + 88 ∨ (stateAt s).toNat + 136 ≤ a.toNat) →
      (ran s).mem a = s.mem a := by
  rcases all h with ⟨-, -, -, m, r⟩ | ⟨n, -⟩
  · have e : next s = ⟨who s, s.slot, (app s).count + 1⟩ := by
      unfold next; rw [ite_eq_left w, r, taken_app h]
    refine ⟨by rw [e], by rw [e], ?_, fun a ha out => by rw [r]; exact taken_mem h a ha out⟩
    rw [e]
    show ((app s).count + 1).toNat = _
    have m' : (app s).count.toNat ≠ 2 ^ 64 - 1 := fun q => m (UInt64.toNat_inj.mp (by rw [q]; decide))
    have := (app s).count.toNat_lt
    rw [UInt64.toNat_add, show (1 : UInt64).toNat = 1 from rfl]; omega
  · exact absurd w n

/-- **3.** Taking it when you already have it is refused with error 10, and only that gives error 10. -/
theorem not_twice {s : SvmState} (h : Real s) :
    code s = 10 ↔ wellFormed s ∧ (app s).holder = who s := by
  rcases all h with ⟨w, -, k, -, -⟩ | ⟨-, -, ⟨f, c⟩ | ⟨f, k, c⟩ | ⟨-, k, -, c⟩⟩
  · exact ⟨fun c => absurd (w.symm.trans c) (by decide), fun q => absurd q.2 k⟩
  · exact ⟨fun c' => absurd (c.symm.trans c') (by decide), fun q => absurd q.1 f⟩
  · exact ⟨fun _ => ⟨f, k⟩, fun _ => c⟩
  · exact ⟨fun c' => absurd (c.symm.trans c') (by decide), fun q => absurd q.2 k⟩

/-- **4.** A refused action changes nothing: the program did not write a single byte. -/
theorem refused_changes_nothing {s : SvmState} (h : Real s) (n : ¬worked s) : ran s = s ∧ next s = app s := by
  rcases all h with ⟨w, -⟩ | ⟨-, r, -⟩
  · exact absurd w n
  · exact ⟨r, by unfold next; rw [ite_eq_right n]⟩

/-- **5.** The count can't run over and start again at zero: it never gets smaller, and a full count refuses. -/
theorem never_starts_again {s : SvmState} (h : Real s) :
    (app s).count.toNat ≤ (next s).count.toNat ∧ ((app s).count = 0xFFFFFFFFFFFFFFFF → ¬worked s) := by
  constructor
  · by_cases w : worked s
    · have := (all_three_right h w).2.2.1; omega
    · rw [(refused_changes_nothing h w).2]; exact Nat.le_refl _
  · intro m w
    rcases all h with ⟨-, -, -, m', -⟩ | ⟨n, -⟩
    · exact m' m
    · exact n w

/-- **6.** For any list of actions, however long: the holder is the last person whose action worked, and the count
    went up by exactly the number of actions that worked. -/
theorem any_history {a z : App} {calls : List SvmState} (h : History a calls z) :
    z.holder = (((calls.filter (fun s => decide (worked s))).getLast?).map who).getD a.holder ∧
    z.count.toNat = a.count.toNat + (calls.filter (fun s => decide (worked s))).length := by
  induction h with
  | none a => exact ⟨rfl, rfl⟩
  | @then_ s rest z r _ ih =>
    obtain ⟨i1, i2⟩ := ih
    by_cases w : worked s
    · obtain ⟨k, -, c, -⟩ := all_three_right r w
      rw [List.filter_cons_of_pos (by simpa using w)]
      constructor
      · rw [i1, k, List.getLast?_cons]
        cases (rest.filter (fun s => decide (worked s))).getLast? <;> rfl
      · rw [i2, c, List.length_cons]; omega
    · rw [List.filter_cons_of_neg (by simpa using w), ← (refused_changes_nothing r w).2]
      exact ⟨i1, i2⟩

/-- What the program answers, for every input: 0, 1 or 10, and exactly when. -/
theorem every_answer {s : SvmState} (h : Real s) :
    code s = if wellFormed s then
      (if (app s).holder = who s then 10 else if (app s).count = 0xFFFFFFFFFFFFFFFF then 1 else 0) else 1 := by
  rcases all h with ⟨w, f, k, m, -⟩ | ⟨-, -, ⟨f, c⟩ | ⟨f, k, c⟩ | ⟨f, k, m, c⟩⟩
  · rw [ite_eq_left f, ite_eq_right k, ite_eq_right m]; exact w
  · rw [ite_eq_right f]; exact c
  · rw [ite_eq_left f, ite_eq_left k]; exact c
  · rw [ite_eq_left f, ite_eq_right k, ite_eq_left m]; exact c

end Crown
