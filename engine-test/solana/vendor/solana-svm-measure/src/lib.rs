#![cfg(feature = "agave-unstable-api")]
#![allow(clippy::arithmetic_side_effects)]
pub mod macros;
pub mod measure;

// Fork: the only change in this copy. A browser tab has no std clock (`Instant::now()` panics on
// wasm32-unknown-unknown), so timings read as zero there. They only feed metrics, never results.
// Same idea as anza-xyz/agave#17402 (closed upstream).
#[cfg(all(target_family = "wasm", target_os = "unknown"))]
pub use no_clock::Instant;
#[cfg(not(all(target_family = "wasm", target_os = "unknown")))]
pub use std::time::Instant;

#[cfg(all(target_family = "wasm", target_os = "unknown"))]
mod no_clock {
    use std::time::Duration;
    #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
    pub struct Instant;
    impl Instant {
        pub fn now() -> Self { Instant }
        pub fn elapsed(&self) -> Duration { Duration::ZERO }
        pub fn duration_since(&self, _earlier: Instant) -> Duration { Duration::ZERO }
    }
}
// This file was changed by Fork, so that a 32-bit browser gives the same answer as a 64-bit server.
