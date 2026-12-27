// ===== app.rs =====
//! Ballot: Fork opens a vote about one app, every holder has one, and it can be moved until the end.
//! State: who may open (32) | how many votes there were u32 | 4 spare
//!        | 64 x (app id 32, block u64, ends i64, yes u32, no u32, number u32, 4 spare)
//!        | 4096 x (number u16, choice u8, used u8, tag 16). A tag stands for one wallet, without saying which.
#![no_std]
#[macro_use]
mod entry;
use entry::{i64_at, put_i64, put_u16, put_u32, put_u64, u16_at, u32_at};

const POLLS: usize = 40;
const MOST: u32 = 64;
const POLL: usize = 64;
const ROWS: usize = POLLS + MOST as usize * POLL;
const SLOTS: usize = 4096;
const ROW: usize = 20;
app!(run, ROWS + SLOTS * ROW);

fn poll(number: u32) -> usize {
    POLLS + ((number - 1) % MOST) as usize * POLL
}
fn run(c: entry::Call) -> Result<(), u64> {
    let (s, now) = (c.state, entry::seconds()?);
    let count = u32_at(s, 32);
    match c.data {
        [1, rest @ ..] if rest.len() == 40 => {
            // nobody yet: 40 zero bytes make the signer the keeper. Fork does this right behind the action that adds this app
            if s[..32] == [0; 32] {
                if rest != [0; 40] {
                    return Err(2);
                }
                s[..32].copy_from_slice(&c.who);
                return Ok(());
            }
            if s[..32] != c.who {
                return Err(2); // only Fork opens a vote
            }
            let (number, ends) = (count + 1, i64_at(rest, 32));
            if ends <= now {
                return Err(entry::BAD);
            }
            // a row has two bytes for the number of its vote
            if number > u16::MAX as u32 {
                return Err(7);
            }
            let p = poll(number);
            if i64_at(s, p + 40) > now {
                return Err(7); // the vote in this place is still going
            }
            s[p..p + 32].copy_from_slice(&rest[..32]);
            put_u64(s, p + 32, entry::block()?);
            put_i64(s, p + 40, ends);
            put_u64(s, p + 48, 0);
            put_u32(s, p + 56, number);
            put_u32(s, 32, number);
            Ok(())
        }
        [2, rest @ ..] if rest.len() == 21 && rest[4] < 2 => {
            let (number, choice, tag) = (u32_at(rest, 0), rest[4], &rest[5..]);
            if number == 0 || number > count || count - number >= MOST {
                return Err(3); // there is no such vote
            }
            let p = poll(number);
            if i64_at(s, p + 40) <= now {
                return Err(4); // this vote is over
            }
            let counts = |choice: u8| p + if choice == 1 { 48 } else { 52 };
            // all 32 rows, always: a row that became free can stand before the row of this wallet
            let (home, mut free, mut old) = (u16_at(tag, 0) as usize, None, None);
            for i in 0..32 {
                let at = ROWS + (home + i) % SLOTS * ROW;
                let of = u16_at(s, at) as u32;
                if s[at + 3] == 0 || of == 0 || of > count || count - of >= MOST {
                    free = free.or(Some(at));
                } else if of == number {
                    if s[at + 4..at + 20] == *tag {
                        if s[at + 2] == choice {
                            return Err(5); // the same again
                        }
                        let (from, to) = (counts(1 - choice), counts(choice));
                        put_u32(s, from, u32_at(s, from) - 1);
                        put_u32(s, to, u32_at(s, to) + 1);
                        s[at + 2] = choice;
                        return Ok(());
                    }
                } else if old.is_none() && i64_at(s, poll(of) + 40) <= now {
                    old = Some(at);
                }
            }
            // no free row: take one of a vote that is over. Its result stays, it was counted already
            let at = free.or(old).ok_or(6u64)?;
            put_u16(s, at, number as u16);
            s[at + 2] = choice;
            s[at + 3] = 1;
            s[at + 4..at + 20].copy_from_slice(tag);
            put_u32(s, counts(choice), u32_at(s, counts(choice)) + 1);
            Ok(())
        }
        _ => Err(entry::BAD),
    }
}

// ===== entry.rs =====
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
