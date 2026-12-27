// ===== app.rs =====
//! Daily quiz: one question a day, one try for everybody, and a streak of right answers.
//! Nothing on a chain is secret. So the answer only comes in as a fingerprint, sha256(answer u8 | 32 random bytes | number u32),
//! and is opened when the day is over.
//! State: keeper 32 | questions so far u16 | people u16 | 4 spare | draft: length u16, text 414 | the question now 512 | the one before 512
//!        | 2048 x result u16 | 2000 x row 48
//! Question: ends i64 | number u16 | stage u8 | answer u8 | late u8 | 3 spare | 4 x how many u32 | fingerprint 32 | bytes 32 | length u16 | text 414
//! Text: the question and four answers, five lines. Result: how many questions counted until here << 3 | 0 open, 1 to 4 the answer, 5 taken back
#![no_std]
#[macro_use]
mod entry;
use entry::{put_i64, put_u16, put_u32, u16_at, u32_at, BAD};

const COUNT: usize = 32;
const PEOPLE: usize = 34;
const DRAFT: usize = 40;
const TEXT: usize = 414;
const NOW: usize = 456;
const BEFORE: usize = 968;
const RESULTS: usize = 1480;
const KEPT: u16 = 2048;
const ROWS: usize = 5576;
const MOST: usize = 2000;
const DAY: i64 = 86400;
const OPEN: u8 = 1;
const KNOWN: u8 = 2;
const BACK: u8 = 3;
app!(run, ROWS + MOST * 48);

/// One person. Only the last two picks are kept apart, everything older is already in `streak`.
/// So Fork can still take back the question of yesterday, and nobody has to be visited when an answer opens.
#[repr(C)]
struct Row {
    key: [u64; 4],
    streak: u16,
    best: u16,
    right: u16,
    played: u16,
    older: u16,
    newer: u16,
    picks: u8, // older | newer << 4
    spare: [u8; 3],
}

fn result(s: &[u8], number: u16) -> u16 {
    u16_at(s, RESULTS + (number % KEPT) as usize * 2)
}
fn put_result(s: &mut [u8], number: u16, r: u16) {
    put_u16(s, RESULTS + (number % KEPT) as usize * 2, r)
}
fn stage(s: &[u8], slot: usize) -> u8 {
    s[slot + 10]
}

fn run(c: entry::Call) -> Result<(), u64> {
    let s = c.state;
    let count = u16_at(s, COUNT);
    match c.data {
        [5, a, b, pick] => answer(s, &c.who, count, u16::from_le_bytes([*a, *b]), *pick),
        [1..=4, ..] => {
            // the very first one who writes a question is the keeper, for good
            if s[..32].iter().all(|b| *b == 0) {
                if c.data[0] != 1 {
                    return Err(BAD);
                }
                s[..32].copy_from_slice(&c.who);
            } else if s[..32] != c.who {
                return Err(2);
            }
            match c.data {
                [1, a, b, text @ ..] => write(s, u16::from_le_bytes([*a, *b]) as usize, text),
                [2, print @ ..] if print.len() == 32 => open(s, count, print),
                [3, right, bytes @ ..] if bytes.len() == 32 && *right < 4 => reveal(s, count, *right, bytes),
                [4, a, b] => take_back(s, count, u16::from_le_bytes([*a, *b])),
                _ => Err(BAD),
            }
        }
        _ => Err(BAD),
    }
}

/// a piece of the next question. Place 0 starts again
fn write(s: &mut [u8], at: usize, text: &[u8]) -> Result<(), u64> {
    let end = at + text.len();
    if text.is_empty() || end > TEXT || (at != 0 && at != u16_at(s, DRAFT) as usize) {
        return Err(BAD);
    }
    s[DRAFT + 2 + at..DRAFT + 2 + end].copy_from_slice(text);
    put_u16(s, DRAFT, end as u16);
    Ok(())
}

/// the written question becomes the question of today
fn open(s: &mut [u8], count: u16, print: &[u8]) -> Result<(), u64> {
    let now = entry::seconds()?;
    let len = u16_at(s, DRAFT) as usize;
    if len == 0 || len > TEXT || count == u16::MAX || s[DRAFT + 2..DRAFT + 2 + len].iter().filter(|b| **b == b'\n').count() != 4 {
        return Err(BAD);
    }
    if count > 0 {
        if stage(s, NOW) == OPEN {
            return Err(9);
        }
        if now < entry::i64_at(s, NOW) {
            return Err(7); // one a day
        }
        s.copy_within(NOW..NOW + 512, BEFORE);
    }
    let number = count + 1;
    let ends = (now.div_euclid(DAY) + 1) * DAY;
    let counted = if count > 0 { result(s, count) >> 3 } else { 0 };
    put_result(s, number, counted << 3);
    let q = &mut s[NOW..NOW + 512];
    q.fill(0);
    put_i64(q, 0, ends);
    put_u16(q, 8, number);
    q[10] = OPEN;
    // Fork came too late: whoever does not see it any more loses nothing
    q[12] = (ends - now < DAY / 2) as u8;
    q[32..64].copy_from_slice(print);
    s.copy_within(DRAFT..DRAFT + 2 + len, NOW + 96);
    put_u16(s, DRAFT, 0);
    put_u16(s, COUNT, number);
    Ok(())
}

/// the day is over: the answer, and the bytes that prove it was fixed before
fn reveal(s: &mut [u8], count: u16, right: u8, bytes: &[u8]) -> Result<(), u64> {
    if stage(s, NOW) != OPEN {
        return Err(3);
    }
    if entry::seconds()? < entry::i64_at(s, NOW) {
        return Err(7);
    }
    if entry::sha256(&[&[right], bytes, &(count as u32).to_le_bytes()])[..] != s[NOW + 32..NOW + 64] {
        return Err(8);
    }
    s[NOW + 10] = KNOWN;
    s[NOW + 11] = right;
    s[NOW + 64..NOW + 96].copy_from_slice(bytes);
    let counted = (result(s, count) >> 3) + (s[NOW + 12] == 0) as u16;
    put_result(s, count, counted << 3 | (right as u16 + 1));
    Ok(())
}

/// a question that was wrong counts for nobody. Only the one now or the one before: older ones are already counted
fn take_back(s: &mut [u8], count: u16, number: u16) -> Result<(), u64> {
    let slot = match number {
        0 => return Err(3),
        n if n == count => NOW,
        n if n + 1 == count => BEFORE,
        _ => return Err(3),
    };
    let was = stage(s, slot);
    if was != OPEN && was != KNOWN {
        return Err(3);
    }
    s[slot + 10] = BACK;
    let less = (was == KNOWN && s[slot + 12] == 0) as u16;
    let r = (result(s, number) >> 3).wrapping_sub(less);
    put_result(s, number, r << 3 | 5);
    if slot == BEFORE {
        let r = result(s, count);
        put_result(s, count, (r >> 3).wrapping_sub(less) << 3 | (r & 7));
    }
    Ok(())
}

fn answer(s: &mut [u8], who: &[u8; 32], count: u16, number: u16, pick: u8) -> Result<(), u64> {
    if count == 0 || number != count || stage(s, NOW) != OPEN {
        return Err(3);
    }
    if entry::seconds()? >= entry::i64_at(s, NOW) {
        return Err(4);
    }
    if pick > 3 {
        return Err(BAD);
    }
    let people = u16_at(s, PEOPLE) as usize;
    if people > MOST {
        return Err(BAD);
    }
    let (head, tail) = s.split_at_mut(ROWS);
    // the rows start at a multiple of 8, and every byte in them is a fine number
    let rows = unsafe { core::slice::from_raw_parts_mut(tail.as_mut_ptr() as *mut Row, MOST) };
    let me: [u64; 4] = core::array::from_fn(|i| entry::u64_at(who, i * 8));
    let at = match rows[..people].iter().position(|r| r.key[0] == me[0] && r.key == me) {
        Some(at) => at,
        None => {
            let at = if people < MOST { people } else { gone(head, rows, count).ok_or(6u64)? };
            if at == people {
                put_u16(head, PEOPLE, people as u16 + 1);
            }
            rows[at] = Row { key: me, streak: 0, best: 0, right: 0, played: 0, older: 0, newer: 0, picks: 0, spare: [0; 3] };
            at
        }
    };
    let r = &mut rows[at];
    if r.newer == count {
        return Err(5);
    }
    settle(head, r, count);
    r.older = r.newer;
    r.newer = count;
    r.picks = r.picks >> 4 | pick << 4;
    r.played = r.played.saturating_add(1);
    let n = NOW + 16 + pick as usize * 4;
    let many = u32_at(head, n) + 1;
    put_u32(head, n, many);
    Ok(())
}

/// the older pick goes into the streak. Nothing up to the question before `newer` can change any more
fn settle(s: &[u8], r: &mut Row, count: u16) {
    if r.older == 0 {
        return;
    }
    if count - r.older >= KEPT {
        r.streak = 0;
        return;
    }
    let was = result(s, r.older);
    match was & 7 {
        5 => {}
        a if a == (r.picks & 15) as u16 + 1 => {
            r.streak = r.streak.saturating_add(1);
            r.right = r.right.saturating_add(1);
            r.best = r.best.max(r.streak);
        }
        _ => r.streak = 0,
    }
    if result(s, r.newer - 1) >> 3 != was >> 3 {
        r.streak = 0; // a question in between was missed
    }
}

/// The table is full: the place of somebody who missed 14 questions or more, the one with the smallest best streak
fn gone(s: &[u8], rows: &[Row], count: u16) -> Option<usize> {
    let counted = result(s, count) >> 3;
    let mut found = None;
    let mut least = u16::MAX;
    for (i, r) in rows.iter().enumerate() {
        let away = count - r.newer >= KEPT || (counted.wrapping_sub(result(s, r.newer) >> 3) & 0x1fff) >= 14;
        if away && (found.is_none() || r.best < least) {
            found = Some(i);
            least = r.best;
        }
    }
    found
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
