//! Tug of war: Moon and Night pull one rope. A new match every day, by the time of the blocks.
//! State: today (48): day u32 | closed days u32 | people 2 x u32 | pulls 2 x u32 | cm 2 x u32 | row of the best u32
//!                    | how often the lead changed u32 | who was ahead last u32 (0 nobody, 1 Moon, 2 Night) | 4 spare
//!        30 closed days, day number n in place n % 30 (56 each): day u32 | people 2 x u16 | pulls u32 | cm 2 x u32 | the best: cm u32, key 32
//!        1024 people of today, in the order they came (48 each): key 32 | cm u32 | pulls u32 | last pull u32, second of the day
//!                    | strength after it u16 | team u8 | 1 spare
#![no_std]
#[macro_use]
mod entry;
use entry::{put_u16, put_u32, u16_at, u32_at};

const DAYS: usize = 48;
const DAY: usize = 56;
const KEPT: usize = 30;
const ROWS: usize = DAYS + KEPT * DAY;
const ROW: usize = 48;
const MOST: usize = 1024;
/// a rested arm: 12 hours in seconds, one second of rest is one more. It moves the rope 100 cm
const RESTED: u32 = 43_200;
const LAST_HOUR: u32 = 23 * 3600;
app!(run, ROWS + MOST * ROW);

fn add(s: &mut [u8], at: usize, n: u32) -> u32 {
    let sum = u32_at(s, at).saturating_add(n);
    put_u32(s, at, sum);
    sum
}
/// the old day goes to the closed days, and today starts empty. Rows of the old day stay, nobody looks at them
fn new_day(s: &mut [u8], today: u32) {
    let people = (u32_at(s, 8), u32_at(s, 12));
    if people.0 + people.1 > 0 {
        let closed = u32_at(s, 4);
        let (d, best) = (DAYS + closed as usize % KEPT * DAY, ROWS + u32_at(s, 32) as usize * ROW);
        s.copy_within(0..4, d);
        put_u16(s, d + 4, people.0 as u16);
        put_u16(s, d + 6, people.1 as u16);
        put_u32(s, d + 8, u32_at(s, 16).saturating_add(u32_at(s, 20)));
        s.copy_within(24..32, d + 12);
        s.copy_within(best + 32..best + 36, d + 20);
        s.copy_within(best..best + 32, d + 24);
        put_u32(s, 4, closed.saturating_add(1));
    }
    s[8..DAYS].fill(0);
    put_u32(s, 0, today);
}
fn run(c: entry::Call) -> Result<(), u64> {
    let team = match c.data {
        [t @ 1..=2] => (t - 1) as usize,
        _ => return Err(entry::BAD),
    };
    let (s, time) = (c.state, entry::seconds()?.max(0) as u64);
    let (today, second) = ((time / 86_400) as u32, (time % 86_400) as u32);
    if today > u32_at(s, 0) {
        new_day(s, today);
    }
    let people = (u32_at(s, 8) + u32_at(s, 12)) as usize;
    let mine = (0..people).map(|i| ROWS + i * ROW).find(|&at| s[at..at + 32] == c.who);
    let at = match mine {
        Some(at) if s[at + 46] as usize != team => return Err(2), // you pull for the other team today
        Some(at) => at,
        None => {
            if people == MOST {
                return Err(4); // all places are taken
            }
            if u32_at(s, 8 + team * 4) >= u32_at(s, 12 - team * 4) + 3 {
                return Err(3); // this team already has 3 people more
            }
            let at = ROWS + people * ROW;
            s[at..at + 32].copy_from_slice(&c.who);
            s[at + 32..at + ROW].fill(0);
            put_u32(s, at + 40, second);
            put_u16(s, at + 44, RESTED as u16);
            s[at + 46] = team as u8;
            add(s, 8 + team * 4, 1);
            at
        }
    };
    let strength = (u16_at(s, at + 44) as u32 + second.saturating_sub(u32_at(s, at + 40))).min(RESTED);
    let mut cm = (strength / (RESTED / 100)).max(1);
    if second >= LAST_HOUR {
        cm *= 2;
    }
    put_u32(s, at + 40, second);
    put_u16(s, at + 44, (strength - strength / 4) as u16);
    add(s, at + 36, 1);
    add(s, 16 + team * 4, 1);
    add(s, 24 + team * 4, cm);
    let best = ROWS + u32_at(s, 32) as usize * ROW;
    if add(s, at + 32, cm) > u32_at(s, best + 32) {
        put_u32(s, 32, ((at - ROWS) / ROW) as u32);
    }
    let (moon, night) = (u32_at(s, 24), u32_at(s, 28));
    let ahead = if moon > night { 1 } else if night > moon { 2 } else { return Ok(()) };
    let before = u32_at(s, 40);
    if before != ahead {
        put_u32(s, 40, ahead);
        if before != 0 {
            add(s, 36, 1);
        }
    }
    Ok(())
}
