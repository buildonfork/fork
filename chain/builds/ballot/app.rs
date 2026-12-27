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
