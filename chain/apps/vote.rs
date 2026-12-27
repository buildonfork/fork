//! Vote: Fork opens a vote, every holder has one, and it can be moved until the end.
//! State: who may open (32) | how many votes there were u64 | 32 x (block u64, ends i64, counts 8 x u32, choices u8, length u8, text 112, 6 spare)
//!        | 8192 x (vote u8, choice u8, tag 16). A tag stands for one wallet, without saying which.
#![no_std]
#[macro_use]
mod entry;
use core::ptr::{copy_nonoverlapping, read_unaligned, write_unaligned};

const MOST: usize = 32;
const POLL: usize = 168;
const POLLS: usize = 40;
const ROWS: usize = POLLS + MOST * POLL;
const SLOTS: usize = 8192;
const ROW: usize = 18;
app!(run, ROWS + SLOTS * ROW);
unsafe fn run(c: entry::Call) -> Result<(), u64> {
    let count = *(c.state.add(32) as *const u64) as usize;
    if count > MOST {
        return Err(entry::BAD);
    }
    match c.data {
        [4, 0, rest @ ..] => {
            let admin = c.state as *mut [u64; 4];
            if count == 0 {
                write_unaligned(admin, c.who);
            } else if read_unaligned(admin) != c.who {
                return Err(44); // somebody else opened the first one
            }
            if count == MOST || rest.len() < 10 || rest.len() > 9 + 112 || rest[8] < 2 || rest[8] > 8 {
                return Err(entry::BAD);
            }
            let (poll, text) = (c.state.add(POLLS + count * POLL), rest.len() - 9);
            write_unaligned(poll as *mut u64, entry::block()?);
            copy_nonoverlapping(rest.as_ptr(), poll.add(8), 8);
            *poll.add(48) = rest[8];
            *poll.add(49) = text as u8;
            copy_nonoverlapping(rest.as_ptr().add(9), poll.add(50), text);
            entry::add_one(c.state.add(32))
        }
        [5, choice, tag @ ..] if tag.len() == 16 => {
            if count == 0 {
                return Err(40);
            }
            let poll = c.state.add(POLLS + (count - 1) * POLL);
            if entry::seconds()? >= read_unaligned(poll.add(8) as *const i64) {
                return Err(41);
            }
            if *choice >= *poll.add(48) {
                return Err(42);
            }
            let counts = poll.add(16) as *mut u32;
            let tag = read_unaligned(tag.as_ptr() as *const u128);
            // a row of an older vote is an empty row. Rows are never taken out, so the first empty one ends the search
            let mut at = tag as usize % SLOTS;
            for _ in 0..256 {
                let row = c.state.add(ROWS + at * ROW);
                if *row != count as u8 {
                    *row = count as u8;
                    *row.add(1) = *choice;
                    write_unaligned(row.add(2) as *mut u128, tag);
                    *counts.add(*choice as usize) += 1;
                    return Ok(());
                }
                if read_unaligned(row.add(2) as *const u128) == tag {
                    let old = *row.add(1);
                    if old == *choice {
                        return Err(45); // the same again
                    }
                    if old > 7 {
                        return Err(entry::BAD);
                    }
                    *counts.add(old as usize) -= 1;
                    *counts.add(*choice as usize) += 1;
                    *row.add(1) = *choice;
                    return Ok(());
                }
                at = (at + 1) % SLOTS;
            }
            Err(43)
        }
        _ => Err(entry::BAD),
    }
}
