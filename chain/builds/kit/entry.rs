// What every app on Fork starts from: it reads what Solana's engine hands to a program. No packages, nothing hidden.
// Layout: https://solana.com/docs/programs/faq#input-parameter-serialization
use core::{panic::PanicInfo, ptr, slice};

#[panic_handler]
fn panic(_: &PanicInfo) -> ! {
    // a jump to nowhere: the engine stops the program and undoes everything
    unsafe { ptr::read_volatile(ptr::null::<u8>()) };
    loop {}
}

extern "C" {
    fn sol_get_clock_sysvar(clock: *mut u8) -> u64;
    #[allow(dead_code)]
    fn sol_sha256(parts: *const u8, count: u64, out: *mut u8) -> u64;
}
fn clock(i: usize) -> Result<u64, u64> {
    let mut c = [0u64; 5];
    match unsafe { sol_get_clock_sysvar(c.as_mut_ptr() as *mut u8) } {
        0 => Ok(c[i]),
        _ => Err(BAD),
    }
}
/// the number of the block this action is in
#[allow(dead_code)]
pub fn block() -> Result<u64, u64> {
    clock(0)
}
/// the time of the block this action is in, in seconds
#[allow(dead_code)]
pub fn seconds() -> Result<i64, u64> {
    clock(4).map(|t| t as i64)
}
/// SHA-256 of these parts, one after the other
#[allow(dead_code)]
pub fn sha256(parts: &[&[u8]]) -> [u8; 32] {
    let mut out = [0u8; 32];
    unsafe { sol_sha256(parts.as_ptr() as *const u8, parts.len() as u64, out.as_mut_ptr()) };
    out
}

/// this call has the wrong accounts, the wrong size, or bytes the app does not know. Own numbers start at 2
pub const BAD: u64 = 1;
unsafe fn number(p: *const u8) -> u64 {
    ptr::read_unaligned(p as *const u64)
}
unsafe fn key(p: *const u8) -> [u8; 32] {
    ptr::read_unaligned(p as *const [u8; 32])
}
struct Account {
    signer: bool,
    writable: bool,
    owner: [u8; 32],
    key: [u8; 32],
    data: *mut u8,
    len: usize,
}
/// one account, and where the next one starts
unsafe fn account(p: *mut u8) -> Result<(Account, *mut u8), u64> {
    if *p != 255 {
        return Err(BAD); // the same account twice
    }
    let len = number(p.add(80)) as usize;
    let a = Account { signer: *p.add(1) == 1, writable: *p.add(2) == 1, key: key(p.add(8)), owner: key(p.add(40)), data: p.add(88), len };
    // the data, 10240 spare bytes, up to the next multiple of 8, and one number
    Ok((a, p.add(88 + ((len + 10240 + 7) & !7) + 8)))
}

/// what an app gets: who signed, its own state (all zero in the beginning), and what they want
#[allow(dead_code)]
pub struct Call {
    pub who: [u8; 32],
    pub state: &'static mut [u8],
    pub data: &'static [u8],
}
/// # Safety
/// `input` is what the engine hands to the program
pub unsafe fn read(input: *mut u8, size: usize) -> Result<Call, u64> {
    if number(input) != 2 {
        return Err(BAD);
    }
    let (signer, next) = account(input.add(8))?;
    let (state, next) = account(next)?;
    let len = number(next) as usize;
    let data = slice::from_raw_parts(next.add(8), len);
    let program = key(next.add(8 + len));
    if !signer.signer || !state.writable || state.owner != program || state.len != size {
        return Err(BAD);
    }
    Ok(Call { who: signer.key, state: slice::from_raw_parts_mut(state.data, size), data })
}

macro_rules! numbers {
    ($($get:ident $set:ident $t:ty),*) => { $(
        #[allow(dead_code)]
        pub fn $get(b: &[u8], at: usize) -> $t { let mut n = [0u8; core::mem::size_of::<$t>()]; n.copy_from_slice(&b[at..at + core::mem::size_of::<$t>()]); <$t>::from_le_bytes(n) }
        #[allow(dead_code)]
        pub fn $set(b: &mut [u8], at: usize, n: $t) { b[at..at + core::mem::size_of::<$t>()].copy_from_slice(&n.to_le_bytes()); }
    )* };
}
numbers!(u16_at put_u16 u16, u32_at put_u32 u32, u64_at put_u64 u64, i64_at put_i64 i64);

/// `app!(run, SIZE);` with `fn run(c: entry::Call) -> Result<(), u64>`
macro_rules! app {
    ($run:ident, $size:expr) => {
        /// # Safety
        /// called by the engine with its own memory
        #[no_mangle]
        pub unsafe extern "C" fn entrypoint(input: *mut u8) -> u64 {
            match entry::read(input, $size).and_then($run) {
                Ok(()) => 0,
                Err(e) => e,
            }
        }
    };
}
