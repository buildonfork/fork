#!/bin/sh
# Builds the four apps and the engine, and writes chain/engine.wasm.
#   PLATFORM_TOOLS=<folder> chain/build.sh          everything
#   chain/build.sh engine                           only the engine, with the apps in apps/built
#   OUT=<file> chain/build.sh engine                writes it there, to test it before others get it
# Needs Rust 1.100.1 with: rustup target add wasm32-unknown-unknown && rustup component add llvm-tools
# The apps need Solana's compiler, unpacked: https://github.com/anza-xyz/platform-tools/releases/tag/v1.59
set -e
cd "$(dirname "$0")"
here=$(pwd)
out=${OUT:-engine.wasm}
export PATH="$HOME/.cargo/bin:$PATH"

if [ "$1" != engine ]; then
  : "${PLATFORM_TOOLS:?set it to the folder with the unpacked platform-tools v1.59}"
  for app in ${APPS:-crown wall names vote}; do
    # from inside the folder with a plain file name, so no path of this computer gets into the app
    (cd apps && "$PLATFORM_TOOLS/rust/bin/rustc" --edition 2021 --crate-type cdylib --target sbpf-solana-solana \
      -C opt-level=2 -C panic=abort -C lto=fat -C strip=symbols -C "linker=$PLATFORM_TOOLS/llvm/bin/ld.lld" \
      -o "built/$app.so" "$app.rs")
  done
fi

bin="$(rustc --print sysroot)/lib/rustlib/$(rustc -vV | sed -n 's/^host: //p')/bin"
# Apple's own `ar` writes no index for browser files, so this uses Rust's llvm-ar
export AR_wasm32_unknown_unknown="$bin/llvm-ar"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$here/../engine-test/solana/target}"
(cd engine && nice -n 10 cargo build --release --locked -j 6 --target wasm32-unknown-unknown)
# written next to it first, so a running server never reads half a file
"$bin/llvm-strip" --strip-all -o "$out.new" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/fork_engine.wasm"
# Rust writes the folders of this computer into its error texts. This file is public, so the home folder
# is painted over with the same number of letters (a full rebuild with other flags would cost many minutes)
perl -0777 -pi -e 's{\Q$ENV{HOME}\E}{"/" . "x" x (length($ENV{HOME}) - 1)}ge' "$out.new"
chmod 644 "$out.new"
mv "$out.new" "$out"
ls -l "$out" apps/built
