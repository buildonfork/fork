import LeanSVM.Compiler.Driver

/-! Turns `Crown/Program.lean` into a Solana program with lean-svm's compiler. It only calls lean-svm.

    lake env lean --run Compile.lean crown.so
-/

open Lean LeanSVM.Compiler

def main (args : List String) : IO UInt32 := do
  let [out] := args | IO.eprintln "Say where to write the file: lake env lean --run Compile.lean crown.so"; return 1
  initSearchPath (← findSysroot)
  let env ← importModules #[{ module := `Crown.Program }] {}
  match compileEntrypoint env `Crown.entrypoint with
  | .error e => IO.eprintln e; return 1
  | .ok r =>
    IO.FS.writeBinFile out r.elfBytes
    IO.println r.formatStats
    return 0
