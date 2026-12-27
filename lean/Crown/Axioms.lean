import Lean.Elab.Command
import Crown.NotEmpty

/-!
Prints what every theorem here rests on, and stops with an error if one uses anything
besides Lean's three standard axioms. `sorry` would show up as `sorryAx`.
-/

open Lean Elab Command

run_cmd liftCoreM do
  let env ← getEnv
  let mut names : Array Name := #[]
  for (n, c) in env.constants.map₁.toList do
    let some i := env.getModuleIdxFor? n | continue
    unless (`Crown).isPrefixOf env.header.moduleNames[i.toNat]! do continue
    if let .thmInfo _ := c then unless n.isInternal do names := names.push n
  let mut lines := ""
  for n in names.qsort (·.toString < ·.toString) do
    let axs := (← collectAxioms n).qsort (·.toString < ·.toString)
    for a in axs do
      unless [``propext, ``Classical.choice, ``Quot.sound].contains a do throwError "{n} uses {a}"
    lines := lines ++ s!"{n}: {if axs.isEmpty then "none" else ", ".intercalate (axs.toList.map toString)}\n"
  logInfo m!"{names.size} theorems\n{lines}"
