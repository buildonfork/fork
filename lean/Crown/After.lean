import Crown.Run

/-! What the memory looks like afterwards. Lean checks it, so nobody has to read it. -/

namespace Crown
open LeanSVM

theorem at_le {s : SvmState} (h : Real s) (c : UInt64) (hc : c.toNat ≤ 20000) :
    stateAt s + c ≤ 0xFFFFFFFFFFFFFFF7 := by
  have := stateAt_hi h
  rw [UInt64.le_iff_toNat_le, at_toNat h c hc, show (0xFFFFFFFFFFFFFFF7 : UInt64).toNat = 2 ^ 64 - 9 from by decide]
  omega

theorem toNat8 (a : UInt64) (h : a.toNat + 8 < 2 ^ 64) : (a + 8).toNat = a.toNat + 8 := by
  rw [UInt64.toNat_add, show (8 : UInt64).toNat = 8 from rfl]; omega

/-- a byte that is not in the 8 written ones stays -/
theorem put_mem {s : SvmState} (h : Real s) (t : SvmState) (c v a : UInt64) (hc : c.toNat ≤ 20000)
    (ha : a.toNat < (stateAt s).toNat + c.toNat ∨ (stateAt s).toNat + c.toNat + 8 ≤ a.toNat) :
    (t.writeU64 (stateAt s + c) v).mem a = t.mem a := by
  have hi := stateAt_hi h
  have e := at_toNat h c hc
  refine SvmState.mem_writeU64_outside _ _ _ _ (at_le h c hc) ?_
  rcases ha with ha | ha
  · left; rw [UInt64.lt_iff_toNat_lt, e]; exact ha
  · right; rw [UInt64.le_iff_toNat_le, toNat8 _ (by rw [e]; omega), e]; exact ha

/-- a number at another place stays -/
theorem put_read {s : SvmState} (h : Real s) (t : SvmState) (c v p : UInt64) (hc : c.toNat ≤ 20000)
    (hp : p.toNat + 8 ≤ (stateAt s).toNat + c.toNat ∨ (stateAt s).toNat + c.toNat + 8 ≤ p.toNat)
    (hq : p.toNat ≤ 2 ^ 64 - 9) :
    (t.writeU64 (stateAt s + c) v).readU64 p = t.readU64 p := by
  have hi := stateAt_hi h
  have e := at_toNat h c hc
  refine SvmState.readU64_writeU64_disjoint _ _ _ _ ?_ (at_le h c hc) ?_
  · rcases hp with hp | hp
    · right; rw [UInt64.le_iff_toNat_le, toNat8 _ (by omega), e]; exact hp
    · left; rw [UInt64.le_iff_toNat_le, toNat8 _ (by rw [e]; omega), e]; exact hp
  · rw [UInt64.le_iff_toNat_le, show (0xFFFFFFFFFFFFFFF7 : UInt64).toNat = 2 ^ 64 - 9 from by decide]; exact hq

/-- the same, for two places in the state -/
theorem put_at {s : SvmState} (h : Real s) (t : SvmState) (c v d : UInt64) (hc : c.toNat ≤ 20000) (hd : d.toNat ≤ 20000)
    (hcd : d.toNat + 8 ≤ c.toNat ∨ c.toNat + 8 ≤ d.toNat) :
    (t.writeU64 (stateAt s + c) v).readU64 (stateAt s + d) = t.readU64 (stateAt s + d) := by
  have hi := stateAt_hi h
  have e := at_toNat h d hd
  exact put_read h t c v _ hc (by omega) (by omega)

/-- Only the 48 bytes of the state change. -/
theorem taken_mem {s : SvmState} (h : Real s) (a : UInt64) (ha : IN ≤ a)
    (hout : a.toNat < (stateAt s).toNat + 88 ∨ (stateAt s).toNat + 136 ≤ a.toNat) :
    (taken s).mem a = s.mem a := by
  unfold taken
  rw [put_mem h _ 128 _ _ (by decide) (by rw [show (128 : UInt64).toNat = 128 from rfl]; omega),
    put_mem h _ 120 _ _ (by decide) (by rw [show (120 : UInt64).toNat = 120 from rfl]; omega),
    put_mem h _ 112 _ _ (by decide) (by rw [show (112 : UInt64).toNat = 112 from rfl]; omega),
    put_mem h _ 104 _ _ (by decide) (by rw [show (104 : UInt64).toNat = 104 from rfl]; omega),
    put_mem h _ 96 _ _ (by decide) (by rw [show (96 : UInt64).toNat = 96 from rfl]; omega),
    put_mem h _ 88 _ _ (by decide) (by rw [show (88 : UInt64).toNat = 88 from rfl]; omega), clocked_mem s a ha]

theorem clocked_len (s : SvmState) : (clocked s).readU64 (IN + 88) = s.readU64 (IN + 88) := by
  unfold clocked
  rw [SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide)]
  rfl

theorem taken_stateAt {s : SvmState} (h : Real s) : stateAt (taken s) = stateAt s := by
  have lo := stateAt_lo h
  have b : (IN + 88 : UInt64).toNat = 0x400000058 := rfl
  have e : (taken s).readU64 (IN + 88) = s.readU64 (IN + 88) := by
    unfold taken
    rw [put_read h _ 128 _ _ (by decide) (by omega) (by omega), put_read h _ 120 _ _ (by decide) (by omega) (by omega),
      put_read h _ 112 _ _ (by decide) (by omega) (by omega), put_read h _ 104 _ _ (by decide) (by omega) (by omega),
      put_read h _ 96 _ _ (by decide) (by omega) (by omega), put_read h _ 88 _ _ (by decide) (by omega) (by omega),
      clocked_len]
  unfold stateAt; rw [e]

theorem taken_app {s : SvmState} (h : Real s) : app (taken s) = ⟨who s, s.slot, (app s).count + 1⟩ := by
  have r88 : (taken s).readU64 (stateAt s + 88) = (who s).a := by
    unfold taken
    rw [put_at h _ 128 _ 88 (by decide) (by decide) (by decide), put_at h _ 120 _ 88 (by decide) (by decide) (by decide),
      put_at h _ 112 _ 88 (by decide) (by decide) (by decide), put_at h _ 104 _ 88 (by decide) (by decide) (by decide),
      put_at h _ 96 _ 88 (by decide) (by decide) (by decide), SvmState.readU64_writeU64_same]
  have r96 : (taken s).readU64 (stateAt s + 96) = (who s).b := by
    unfold taken
    rw [put_at h _ 128 _ 96 (by decide) (by decide) (by decide), put_at h _ 120 _ 96 (by decide) (by decide) (by decide),
      put_at h _ 112 _ 96 (by decide) (by decide) (by decide), put_at h _ 104 _ 96 (by decide) (by decide) (by decide),
      SvmState.readU64_writeU64_same]
  have r104 : (taken s).readU64 (stateAt s + 104) = (who s).c := by
    unfold taken
    rw [put_at h _ 128 _ 104 (by decide) (by decide) (by decide), put_at h _ 120 _ 104 (by decide) (by decide) (by decide),
      put_at h _ 112 _ 104 (by decide) (by decide) (by decide), SvmState.readU64_writeU64_same]
  have r112 : (taken s).readU64 (stateAt s + 112) = (who s).d := by
    unfold taken
    rw [put_at h _ 128 _ 112 (by decide) (by decide) (by decide), put_at h _ 120 _ 112 (by decide) (by decide) (by decide),
      SvmState.readU64_writeU64_same]
  have r120 : (taken s).readU64 (stateAt s + 120) = s.slot := by
    unfold taken
    rw [put_at h _ 128 _ 120 (by decide) (by decide) (by decide), SvmState.readU64_writeU64_same]
  have r128 : (taken s).readU64 (stateAt s + 128) = (app s).count + 1 := by
    unfold taken; rw [SvmState.readU64_writeU64_same]
  show App.mk (keyAt (taken s) (stateAt (taken s) + 88)) ((taken s).readU64 (stateAt (taken s) + 120))
    ((taken s).readU64 (stateAt (taken s) + 128)) = _
  unfold keyAt
  rw [taken_stateAt h, UInt64.add_assoc, UInt64.add_assoc, UInt64.add_assoc, show (88 + 8 : UInt64) = 96 from rfl,
    show (88 + 16 : UInt64) = 104 from rfl, show (88 + 24 : UInt64) = 112 from rfl, r88, r96, r104, r112, r120, r128]

/-- The program, in one sentence: refused with nothing changed, or taken by somebody who signed. -/
theorem all {s : SvmState} (h : Real s) :
    (worked s ∧ wellFormed s ∧ (app s).holder ≠ who s ∧ (app s).count ≠ 0xFFFFFFFFFFFFFFFF ∧ ran s = taken s) ∨
    (¬worked s ∧ ran s = s ∧
      ((¬wellFormed s ∧ code s = BAD) ∨ (wellFormed s ∧ (app s).holder = who s ∧ code s = ALREADY) ∨
        (wellFormed s ∧ (app s).holder ≠ who s ∧ (app s).count = 0xFFFFFFFFFFFFFFFF ∧ code s = BAD))) := by
  have r := run s h
  unfold worked code ran SolanaM.runEntry
  rw [r]
  have hA : ALREADY ≠ 0 := by decide
  have hB : BAD ≠ 0 := by decide
  by_cases w : wellFormed s
  · by_cases k : (app s).holder = who s
    · right; simp [w, k, hA]
    · by_cases m : (app s).count = 0xFFFFFFFFFFFFFFFF
      · right; simp [w, k, m, hB]
      · left; simp [w, k, m]
  · right; simp [w, hB]

end Crown
