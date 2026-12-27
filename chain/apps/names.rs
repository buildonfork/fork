//! Names: one name for each key, and each name only once.
//! State: how many u64, 1024 x (key 32, length u8, name 16)
#![no_std]
#[macro_use]
mod entry;
use core::ptr::{read_unaligned, write_unaligned};

const MOST: usize = 1024;
const ROW: usize = 49;
app!(run, 8 + MOST * ROW);
unsafe fn run(c: entry::Call) -> Result<(), u64> {
    let [3, name @ ..] = c.data else { return Err(entry::BAD) };
    if name.len() < 2 || name.len() > 16 {
        return Err(32);
    }
    let mut text = [0u8; 16];
    for (i, b) in name.iter().enumerate() {
        if !matches!(*b, b'a'..=b'z' | b'0'..=b'9' | b'-') {
            return Err(32);
        }
        text[i] = *b;
    }
    // no name can hold a zero, so the 16 bytes alone say if two names are the same
    let text = u128::from_le_bytes(text);
    let count = *(c.state as *const u64) as usize;
    if count > MOST {
        return Err(entry::BAD);
    }
    let rows = c.state.add(8);
    for i in 0..count {
        let row = rows.add(i * ROW);
        if read_unaligned(row as *const [u64; 4]) == c.who {
            return Err(31); // you already have one
        }
        if read_unaligned(row.add(33) as *const u128) == text {
            return Err(30); // taken
        }
    }
    if count == MOST {
        return Err(33); // full
    }
    let row = rows.add(count * ROW);
    write_unaligned(row as *mut [u64; 4], c.who);
    *row.add(32) = name.len() as u8;
    write_unaligned(row.add(33) as *mut u128, text);
    entry::add_one(c.state)
}
