import Crown.Words

/-! The work behind `Crown/Rules.lean`. Lean checks it, so nobody has to read it. -/

namespace Crown
open LeanSVM

/-! ### Addresses -/

theorem mask_eq (x : UInt64) : (x &&& 0xFFFFFFFFFFFFFFF8).toNat = x.toNat / 8 * 8 := by
  have hx := x.toNat_lt
  rw [UInt64.toNat_and]
  have hm : (0xFFFFFFFFFFFFFFF8 : UInt64).toNat = (2 ^ 61 - 1) * 2 ^ 3 := by decide
  rw [hm, show (8 : Nat) = 2 ^ 3 from rfl]
  apply Nat.eq_of_testBit_eq
  intro i
  rw [Nat.testBit_and, Nat.testBit_mul_two_pow, Nat.testBit_mul_two_pow, Nat.testBit_two_pow_sub_one,
    Nat.testBit_div_two_pow]
  by_cases h3 : 3 ≤ i
  · rw [show i - 3 + 3 = i by omega]
    by_cases h64 : i - 3 < 61
    · simp [h3, h64]
    · have : x.toNat.testBit i = false := by
        apply Nat.testBit_lt_two_pow
        calc x.toNat < 2 ^ 64 := hx
          _ ≤ 2 ^ i := Nat.pow_le_pow_right (by decide) (by omega)
      simp [this]
  · simp [h3]

theorem stateAt_toNat {s : SvmState} (h : Real s) :
    (stateAt s).toNat = 0x400000008 + ((s.readU64 (IN + 88)).toNat + 10343) / 8 * 8 := by
  have hs := h.small
  unfold stateAt
  have e : (s.readU64 (IN + 88) + 10343).toNat = (s.readU64 (IN + 88)).toNat + 10343 := by
    rw [UInt64.toNat_add, show (10343 : UInt64).toNat = 10343 from rfl]; omega
  rw [UInt64.toNat_add, mask_eq, e, show (IN + 8 : UInt64).toNat = 0x400000008 from rfl]
  omega

theorem stateAt_lo {s : SvmState} (h : Real s) : 0x400000008 + 10336 ≤ (stateAt s).toNat := by
  rw [stateAt_toNat h]; omega

theorem stateAt_hi {s : SvmState} (h : Real s) : (stateAt s).toNat ≤ 0x400000008 + 10496103 := by
  have := h.small
  rw [stateAt_toNat h]; omega

/-- `p + c` does not run over -/
theorem at_toNat {s : SvmState} (h : Real s) (c : UInt64) (hc : c.toNat ≤ 20000) :
    (stateAt s + c).toNat = (stateAt s).toNat + c.toNat := by
  have := stateAt_hi h
  rw [UInt64.toNat_add]; omega

/-! ### One step of the machine -/

theorem pubkeyEq_run (p q : Ptr) (s : SvmState) :
    pubkeyEq p q s = .ok (decide (keyAt s p = keyAt s q)) s := by
  unfold pubkeyEq rawLoadU64 keyAt
  simp only [Bind.bind, Pure.pure, SolanaM.bind, Key.mk.injEq]
  by_cases h0 : s.readU64 p = s.readU64 q <;> by_cases h1 : s.readU64 (p + 8) = s.readU64 (q + 8) <;>
    by_cases h2 : s.readU64 (p + 16) = s.readU64 (q + 16) <;>
    by_cases h3 : s.readU64 (p + 24) = s.readU64 (q + 24) <;>
    simp [h0, h1, h2, h3, SolanaM.bind, SolanaM.pure]

/-- where the clock is put for a moment -/
abbrev BUF : UInt64 := 0x200000FD8

/-- the memory after the program asked for the clock -/
def clocked (s : SvmState) : SvmState :=
  ((((({ s with stackSp := BUF }).writeU64 BUF s.slot).writeU64 (BUF + 8) s.epochStartTimestamp).writeU64
    (BUF + 16) s.epoch).writeU64 (BUF + 24) s.leaderScheduleEpoch).writeU64 (BUF + 32) s.unixTimestamp

theorem clock_run (s : SvmState) (h : s.stackSp = 0x200001000) :
    (rawStackAlloc 40 s = .ok BUF { s with stackSp := BUF }) ∧
    sysGetClock BUF { s with stackSp := BUF } = .ok 0 (clocked s) := by
  constructor
  · unfold rawStackAlloc; rw [h]; rfl
  · unfold sysGetClock clocked
    rw [ite_eq_right (by decide), ite_eq_right (by decide)]

theorem clocked_slot (s : SvmState) : (clocked s).readU64 BUF = s.slot := by
  unfold clocked
  rw [SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_disjoint _ _ _ _ (by decide) (by decide) (by decide),
    SvmState.readU64_writeU64_same]

theorem clocked_mem (s : SvmState) (a : UInt64) (ha : IN ≤ a) : (clocked s).mem a = s.mem a := by
  have hle : ∀ c : UInt64, c ≤ IN → c ≤ a := fun c hc => UInt64.le_trans hc ha
  unfold clocked
  rw [SvmState.mem_writeU64_outside _ _ _ _ (by decide) (Or.inr (hle _ (by decide))),
    SvmState.mem_writeU64_outside _ _ _ _ (by decide) (Or.inr (hle _ (by decide))),
    SvmState.mem_writeU64_outside _ _ _ _ (by decide) (Or.inr (hle _ (by decide))),
    SvmState.mem_writeU64_outside _ _ _ _ (by decide) (Or.inr (hle _ (by decide))),
    SvmState.mem_writeU64_outside _ _ _ _ (by decide) (Or.inr (hle _ (by decide)))]

/-- the memory after the crown was taken -/
def taken (s : SvmState) : SvmState :=
  (((((((clocked s).writeU64 (stateAt s + 88) (who s).a).writeU64 (stateAt s + 96) (who s).b).writeU64
    (stateAt s + 104) (who s).c).writeU64 (stateAt s + 112) (who s).d).writeU64 (stateAt s + 120) s.slot).writeU64
    (stateAt s + 128) ((app s).count + 1))

end Crown
