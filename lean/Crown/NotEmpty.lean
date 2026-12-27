import Crown.Rules

/-!
# The rules are about something

A rule like "if it worked, then ..." would also be true for a program that never works. So here are real memories,
byte by byte, for which each case happens: the crown moves, it is refused for each reason, and two people take it in a row.
-/

namespace Crown
open LeanSVM

/-- A memory as Solana lays it out: a person (first byte of the address: `person`) without data, and the app's state. -/
def memory (person signed holder count full : UInt8) : SvmState where
  mem a :=
    let o := (a - IN).toNat
    if o = 0 then 2                              -- two accounts
    else if o = 8 then 0xFF                      -- the person
    else if o = 9 then signed
    else if o = 16 then person
    else if o = 10344 then 0xFF                  -- the state
    else if o = 10346 then 1                     -- writable
    else if o = 10384 then 7                     -- its owner
    else if o = 10424 then 48                    -- its size
    else if o = 10432 then holder
    else if o = 10472 then count
    else if 10473 ≤ o ∧ o < 10480 then full
    else if o = 20728 then 1                     -- one byte of data
    else if o = 20736 then 1                     -- it is a 1
    else if o = 20737 then 7                     -- the program's own address
    else 0

theorem real_takes : Real (memory 3 1 0 0 0) := ⟨by decide +kernel, rfl⟩
theorem real_again : Real (memory 3 1 3 1 0) := ⟨by decide +kernel, rfl⟩
theorem real_unsigned : Real (memory 3 0 0 0 0) := ⟨by decide +kernel, rfl⟩
theorem real_full : Real (memory 3 1 0 0xFF 0xFF) := ⟨by decide +kernel, rfl⟩
theorem real_next : Real (memory 5 1 3 1 0) := ⟨by decide +kernel, rfl⟩

/-- person 3 signs, nobody holds the crown: it works, and the crown moves (rules 1 and 2) -/
theorem it_moves : worked (memory 3 1 0 0 0) ∧ (next (memory 3 1 0 0 0)).holder ≠ (app (memory 3 1 0 0 0)).holder := by
  have w : worked (memory 3 1 0 0 0) := by
    unfold worked; rw [every_answer real_takes]; decide +kernel
  refine ⟨w, ?_⟩
  rw [(all_three_right real_takes w).1]; decide +kernel

/-- person 3 holds it already: error 10 (rule 3) -/
theorem it_says_ten : code (memory 3 1 3 1 0) = 10 := by
  rw [every_answer real_again]; decide +kernel

/-- person 3 did not sign: refused (rules 1 and 4) -/
theorem it_wants_a_signature : code (memory 3 0 0 0 0) = 1 := by
  rw [every_answer real_unsigned]; decide +kernel

/-- the count is full: refused (rule 5) -/
theorem it_can_be_full :
    (app (memory 3 1 0 0xFF 0xFF)).count = 0xFFFFFFFFFFFFFFFF ∧ code (memory 3 1 0 0xFF 0xFF) = 1 := by
  refine ⟨by decide +kernel, ?_⟩
  rw [every_answer real_full]; decide +kernel

/-- person 3 takes it, person 3 tries again, then person 5 takes it: a history of three calls, two worked (rule 6) -/
theorem two_in_a_row :
    ∃ z, History ⟨⟨0, 0, 0, 0⟩, 0, 0⟩ [memory 3 1 0 0 0, memory 3 1 3 1 0, memory 5 1 3 1 0] z ∧
      z.holder = ⟨5, 0, 0, 0⟩ ∧ z.count = 2 := by
  have w1 : worked (memory 3 1 0 0 0) := it_moves.1
  have w2 : ¬worked (memory 3 1 3 1 0) := by unfold worked; rw [it_says_ten]; decide
  have w3 : worked (memory 5 1 3 1 0) := by
    unfold worked; rw [every_answer real_next]; decide +kernel
  have n (s : SvmState) (r : Real s) (w : worked s) : next s = ⟨who s, s.slot, (app s).count + 1⟩ := by
    rcases all r with ⟨-, -, -, -, t⟩ | ⟨x, -⟩
    · unfold next; rw [ite_eq_left w, t, taken_app r]
    · exact absurd w x
  have a0 : app (memory 3 1 0 0 0) = ⟨⟨0, 0, 0, 0⟩, 0, 0⟩ := by decide +kernel
  have a1 : next (memory 3 1 0 0 0) = app (memory 3 1 3 1 0) := by rw [n _ real_takes w1]; decide +kernel
  have a2 : next (memory 3 1 3 1 0) = app (memory 5 1 3 1 0) := by
    rw [(refused_changes_nothing real_again w2).2]; decide +kernel
  refine ⟨next (memory 5 1 3 1 0), ?_, ?_, ?_⟩
  · rw [← a0]
    refine .then_ real_takes ?_
    rw [a1]
    refine .then_ real_again ?_
    rw [a2]
    exact .then_ real_next (.none _)
  · rw [n _ real_next w3]; decide +kernel
  · rw [n _ real_next w3]; decide +kernel

end Crown
