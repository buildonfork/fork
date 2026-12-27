// Shared by the four apps: reads what Solana's engine hands to a program. No packages, nothing hidden.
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
}
/// the number of the block this action is in
#[allow(dead_code)]
pub fn block() -> Result<u64, u64> {
    let mut clock = [0u64; 5];
    match unsafe { sol_get_clock_sysvar(clock.as_mut_ptr() as *mut u8) } {
        0 => Ok(clock[0]),
        _ => Err(BAD),
    }
}

/// the time of the block this action is in, in seconds
#[allow(dead_code)]
pub fn seconds() -> Result<i64, u64> {
    let mut clock = [0u64; 5];
    match unsafe { sol_get_clock_sysvar(clock.as_mut_ptr() as *mut u8) } {
        0 => Ok(clock[4] as i64),
        _ => Err(BAD),
    }
}

/// this call has the wrong accounts or the wrong size
pub const BAD: u64 = 1;
type Key = [u64; 4];
struct Account {
    signer: bool,
    writable: bool,
    owner: Key,
    key: Key,
    data: *mut u8,
    len: usize,
}
unsafe fn number(p: *const u8) -> u64 {
    ptr::read_unaligned(p as *const u64)
}
unsafe fn key(p: *const u8) -> Key {
    ptr::read_unaligned(p as *const Key)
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

/// what an app gets: who signed, its own state, and what they want
#[allow(dead_code)]
pub struct Call {
    pub who: Key,
    pub state: *mut u8,
    pub data: &'static [u8],
}
pub unsafe fn read(input: *mut u8, state_len: usize) -> Result<Call, u64> {
    if number(input) != 2 {
        return Err(BAD);
    }
    let (signer, next) = account(input.add(8))?;
    let (state, next) = account(next)?;
    let len = number(next) as usize;
    let data = slice::from_raw_parts(next.add(8), len);
    let program = key(next.add(8 + len));
    if !signer.signer || !state.writable || state.owner != program || state.len != state_len {
        return Err(BAD);
    }
    Ok(Call { who: signer.key, state: state.data, data })
}
#[allow(dead_code)]
pub fn add_one(p: *mut u8) -> Result<(), u64> {
    let p = p as *mut u64;
    unsafe { *p = (*p).checked_add(1).ok_or(BAD)? };
    Ok(())
}
macro_rules! app {
    ($run:ident, $len:expr) => {
        /// # Safety
        /// called by the engine with its own memory
        #[no_mangle]
        pub unsafe extern "C" fn entrypoint(input: *mut u8) -> u64 {
            match entry::read(input, $len).and_then(|c| unsafe { $run(c) }) {
                Ok(()) => 0,
                Err(e) => e,
            }
        }
    };
}
