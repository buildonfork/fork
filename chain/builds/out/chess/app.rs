// ===== app.rs =====
//! Chess: 64 boards. Every move is an action, and this program refuses every move that is not legal.
//! Your first move opens a board. Whoever answers it sits down on the other side. Two people, one board, no prizes.
//!
//! State (61,456 bytes): games u32 | moves u32 | mates u32 | 4 spare | 64 x board | 512 x row
//! Board (640): status u8 (0 free, 1 waiting for an answer, 2 being played, 3 over) | result u8 (1 white won, 2 black won, 3 draw, 0 none)
//!   | how u8 (1 mate, 2 stalemate, 3 same position three times, 4 fifty moves, 5 nobody can mate, 6 agreed, 7 left, 8 time)
//!   | turn u8 (0 white, 1 black) | castling u8 (1, 2 white short, long; 4, 8 black) | en passant square u8 (255 none)
//!   | half moves without a pawn or a capture u8 | moves back to which a position can repeat u8 | plies u16 | draw offer u8 (1 white, 2 black)
//!   | in the ladder u8 | game u32 | started i64 | last action i64 | white 32 | black 32 | 64 squares, a8 first | 240 x move u16 (the newest 240, ply % 240)
//! A square: 0 empty, 1 to 6 pawn, knight, bishop, rook, queen, king, plus 8 for black.
//! A move: from | to << 6 | new piece << 12 | took something << 15
//! Row of the ladder (40): key 32 | won u16 | drawn u16 | lost u16 | 2 spare
//!
//! Actions: open [1] from to new-piece | move or answer [2] board game(u32) from to new-piece | leave [3] board game
//!   | offer a draw, or take the offer [4] board game | the other one's time is over [5] board game
#![no_std]
#[macro_use]
mod entry;
use entry::{i64_at, put_i64, put_u16, put_u32, u16_at, u32_at, BAD};

const BOARDS: usize = 64;
const BOARD: usize = 640;
const TOP: usize = 16;
const LADDER: usize = TOP + BOARDS * BOARD;
const ROWS: usize = 512;
const ROW: usize = 40;
const SIZE: usize = LADDER + ROWS * ROW;
app!(run, SIZE);

// where things are on a board
const RESULT: usize = 1;
const HOW: usize = 2;
const TURN: usize = 3;
const CASTLE: usize = 4;
const EP: usize = 5;
const HALF: usize = 6;
const REPEAT: usize = 7;
const PLIES: usize = 8;
const OFFER: usize = 10;
const COUNTED: usize = 11;
const GAME: usize = 12;
const STARTED: usize = 16;
const LAST: usize = 24;
const WHITE: usize = 32;
const SQUARES: usize = 96;
const MOVES: usize = 160;
const KEPT: usize = 240;

/// a day for every move: free actions come back at midnight UTC, so running out of them never loses a game
const DAY: i64 = 86_400;
const HOUR: i64 = 3_600;
/// games one person can sit at, at the same time
const MOST: usize = 3;
/// from here on a game counts, also when somebody leaves: five moves each
const REAL: u16 = 10;

// why the program says no
const GONE: u64 = 2;
const OVER: u64 = 3;
const TURN_NO: u64 = 4;
const TAKEN: u64 = 5;
const ENOUGH: u64 = 6;
const FULL: u64 = 7;
const CANNOT: u64 = 8;
const CHECK: u64 = 9;
const EARLY: u64 = 10;
const YOURS: u64 = 11;
const OFFERED: u64 = 12;
const SELF: u64 = 13;
const ALONE: u64 = 14;

type Squares = [u8; 64];
const START: Squares = [
    12, 10, 11, 13, 14, 11, 10, 12, 9, 9, 9, 9, 9, 9, 9, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, //
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 4, 2, 3, 5, 6, 3, 2, 4,
];
/// the first four like a rook, the last four like a bishop
const WAYS: [(i32, i32); 8] = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)];
const JUMPS: [(i32, i32); 8] = [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)];

/// a position: what is needed to know which moves are legal
#[derive(Clone, Copy)]
struct Place {
    b: Squares,
    black: bool,
    castle: u8,
    ep: u8,
}
fn kind(p: u8) -> u8 {
    p & 7
}
fn is(p: u8, black: bool) -> bool {
    p != 0 && (p > 8) == black
}
fn step(i: usize, d: (i32, i32)) -> Option<usize> {
    let (x, y) = ((i & 7) as i32 + d.0, (i >> 3) as i32 + d.1);
    if (x | y) & !7 != 0 {
        None
    } else {
        Some((y * 8 + x) as usize)
    }
}
/// how many squares there are from here to the edge
fn room(i: usize, d: (i32, i32)) -> usize {
    let (x, y) = (i & 7, i >> 3);
    let a = if d.0 > 0 { 7 - x } else if d.0 < 0 { x } else { 7 };
    let b = if d.1 > 0 { 7 - y } else if d.1 < 0 { y } else { 7 };
    if a < b { a } else { b }
}
/// the first piece in a direction
fn see(b: &Squares, from: usize, d: (i32, i32)) -> Option<usize> {
    let (by, mut i) = ((d.1 * 8 + d.0) as isize, from as isize);
    for _ in 0..room(from, d) {
        i += by;
        if b[(i & 63) as usize] != 0 {
            return Some((i & 63) as usize);
        }
    }
    None
}
/// can this piece go along direction number w
fn slides(p: u8, w: usize) -> bool {
    let k = kind(p);
    k == 5 || k == if w < 4 { 4 } else { 3 }
}
/// is this square attacked by that side
fn hit(b: &Squares, i: usize, black: bool) -> bool {
    let c: u8 = if black { 8 } else { 0 };
    let back = if black { -1 } else { 1 };
    let there = |d, p: u8| matches!(step(i, d), Some(t) if b[t] == p + c);
    if there((-1, back), 1) || there((1, back), 1) {
        return true;
    }
    for d in JUMPS {
        if there(d, 2) {
            return true;
        }
    }
    for (w, d) in WAYS.into_iter().enumerate() {
        if there(d, 6) {
            return true;
        }
        if let Some(t) = see(b, i, d) {
            if is(b[t], black) && slides(b[t], w) {
                return true;
            }
        }
    }
    false
}
fn king(b: &Squares, black: bool) -> usize {
    let k = if black { 14 } else { 6 };
    b.iter().position(|&p| p == k).unwrap_or(0)
}
/// which castling is gone when something moves from or to this square
fn keep(i: usize) -> u8 {
    match i {
        60 => 12,
        63 => 14,
        56 => 13,
        4 => 3,
        7 => 11,
        0 => 7,
        _ => 15,
    }
}

/// Plays a move, or says why not. Gives back: was something taken, and can no earlier position come back.
fn play(g: &mut Place, from: usize, to: usize, new: u8) -> Result<(bool, bool), u64> {
    let me = g.black;
    let p = g.b[from];
    if !is(p, me) || is(g.b[to], me) {
        return Err(CANNOT);
    }
    let (x, y, tx, ty) = ((from & 7) as i32, (from >> 3) as i32, (to & 7) as i32, (to >> 3) as i32);
    let (dx, dy) = (tx - x, ty - y);
    let (ax, ay) = (dx.abs(), dy.abs());
    let k = kind(p);
    let (mut took, mut passed, mut rook) = (g.b[to] != 0, false, None);
    let mut ep = 255;
    let fine = match k {
        1 => {
            let ahead = if me { 1 } else { -1 };
            let last = ty == if me { 7 } else { 0 };
            if last != (2..=5).contains(&new) || (!last && new != 0) {
                return Err(CANNOT);
            }
            if dx == 0 {
                let two = dy == 2 * ahead && y == if me { 1 } else { 6 } && g.b[(from + to) / 2] == 0;
                if two {
                    let mid = (from + to) / 2;
                    // the square behind it only matters when a pawn stands ready to take there
                    let foe = if me { 1 } else { 9 };
                    if (tx > 0 && g.b[to - 1] == foe) || (tx < 7 && g.b[to + 1] == foe) {
                        ep = mid as u8;
                    }
                }
                !took && (dy == ahead || two)
            } else {
                passed = !took && to as u8 == g.ep;
                ax == 1 && dy == ahead && (took || passed)
            }
        }
        2 => ax + ay == 3 && ax != 0 && ay != 0,
        6 if ax <= 1 && ay <= 1 => true,
        6 => {
            // castling: the king did not move, nothing in between, not out of check and not through check
            let home = if me { 4 } else { 60 };
            let short = dx == 2;
            let right = (if short { 1 } else { 2 }) << if me { 2 } else { 0 };
            let mid = if short { from + 1 } else { from.wrapping_sub(1) };
            if from != home || dy != 0 || ax != 2 || g.castle & right == 0 {
                return Err(CANNOT);
            }
            if g.b[mid] != 0 || took || (!short && g.b[from - 3] != 0) {
                return Err(CANNOT);
            }
            if hit(&g.b, from, !me) || hit(&g.b, mid, !me) {
                return Err(CHECK);
            }
            rook = Some((if short { from + 3 } else { from - 4 }, mid));
            true
        }
        _ => {
            let straight = dx == 0 || dy == 0;
            let way = (dx.signum(), dy.signum());
            let far = if ax > ay { ax } else { ay };
            let mut free = (straight && k != 3) || (ax == ay && k != 4);
            if free {
                let (by, mut i) = ((way.1 * 8 + way.0) as isize, from as isize);
                for _ in 1..far {
                    i += by;
                    if g.b[(i & 63) as usize] != 0 {
                        free = false;
                        break;
                    }
                }
            }
            free
        }
    };
    if !fine || (k != 1 && new != 0) {
        return Err(CANNOT);
    }
    g.b[from] = 0;
    g.b[to] = if new != 0 { new | (p & 8) } else { p };
    if passed {
        g.b[if me { to - 8 } else { to + 8 }] = 0;
        took = true;
    }
    if let Some((a, b)) = rook {
        g.b[b] = g.b[a];
        g.b[a] = 0;
    }
    if hit(&g.b, king(&g.b, me), !me) {
        return Err(CHECK);
    }
    let castle = g.castle & keep(from) & keep(to);
    let fresh = took || k == 1 || castle != g.castle || g.ep != 255;
    g.castle = castle;
    g.ep = ep;
    g.black = !me;
    Ok((took, fresh))
}

/// Who gives check, and is there any legal move at all? Stops at the first one it finds.
/// Every square is one bit. `allowed` says where a move helps: anywhere, or onto the line of the check.
fn look(g: &Place) -> (bool, bool) {
    let (b, me) = (&g.b, g.black);
    let home = king(b, me);
    let foe = if me { 0 } else { 8 };
    let (mut checks, mut allowed) = (0u32, !0u64);
    let ahead: i32 = if me { 1 } else { -1 };
    for d in [(-1, ahead), (1, ahead)] {
        if let Some(t) = step(home, d) {
            if b[t] == 1 + foe {
                checks += 1;
                allowed = 1 << t;
            }
        }
    }
    for d in JUMPS {
        if let Some(t) = step(home, d) {
            if b[t] == 2 + foe {
                checks += 1;
                allowed = 1 << t;
            }
        }
    }
    // from the king outwards: a line with check, or a piece of ours that may not leave its line
    let mut pins = [(64usize, 0u64); 8];
    for (w, d) in WAYS.into_iter().enumerate() {
        let (by, mut i) = ((d.1 * 8 + d.0) as isize, home as isize);
        let (mut line, mut own) = (0u64, 64usize);
        for _ in 0..room(home, d) {
            i += by;
            let t = (i & 63) as usize;
            line |= 1 << t;
            let p = b[t];
            if p == 0 {
                continue;
            }
            if is(p, me) {
                if own != 64 {
                    break;
                }
                own = t;
                continue;
            }
            if slides(p, w) {
                if own == 64 {
                    checks += 1;
                    allowed = line;
                } else {
                    pins[w] = (own, line);
                }
            }
            break;
        }
    }
    if checks < 2 {
        for i in 0..64 {
            let p = b[i];
            if !is(p, me) || i == home {
                continue;
            }
            let mut may = allowed;
            for (at, line) in pins {
                if at == i {
                    may &= line;
                }
            }
            if may != 0 && moves(g, i, may) {
                return (checks > 0, true);
            }
        }
    }
    // the king itself: it does not cover the squares behind it
    let mut bare = *b;
    bare[home] = 0;
    for d in WAYS {
        if let Some(t) = step(home, d) {
            if !is(b[t], me) && !hit(&bare, t, !me) {
                return (checks > 0, true);
            }
        }
    }
    (checks > 0, false)
}
/// can this piece, which is not the king, go to one of these squares
fn moves(g: &Place, i: usize, may: u64) -> bool {
    let (b, me) = (&g.b, g.black);
    let on = |t: usize| may >> t & 1 == 1;
    match kind(b[i]) {
        1 => {
            let ahead: i32 = if me { 1 } else { -1 };
            if let Some(t) = step(i, (0, ahead)) {
                if b[t] == 0 {
                    if on(t) {
                        return true;
                    }
                    if i >> 3 == if me { 1 } else { 6 } {
                        let far = 2 * t - i;
                        if b[far] == 0 && on(far) {
                            return true;
                        }
                    }
                }
            }
            for d in [(-1, ahead), (1, ahead)] {
                if let Some(t) = step(i, d) {
                    if is(b[t], !me) && on(t) {
                        return true;
                    }
                    // two pawns leave the row at once: only trying it shows whether the king stays covered
                    if t as u8 == g.ep && play(&mut g.clone(), i, t, 0).is_ok() {
                        return true;
                    }
                }
            }
            false
        }
        2 => JUMPS.into_iter().any(|d| matches!(step(i, d), Some(t) if on(t) && !is(b[t], me))),
        _ => {
            for (w, d) in WAYS.into_iter().enumerate() {
                if !slides(b[i], w) {
                    continue;
                }
                let (by, mut n) = ((d.1 * 8 + d.0) as isize, i as isize);
                for _ in 0..room(i, d) {
                    n += by;
                    let t = (n & 63) as usize;
                    if is(b[t], me) {
                        break;
                    }
                    if on(t) {
                        return true;
                    }
                    if b[t] != 0 {
                        break;
                    }
                }
            }
            false
        }
    }
}
/// two kings, one knight or bishop with them, or bishops that all stand on one color: nobody can mate
fn poor(b: &Squares) -> bool {
    let (mut knights, mut bishops, mut colors) = (0, 0, 0u8);
    for (i, &p) in b.iter().enumerate() {
        match kind(p) {
            0 | 6 => {}
            2 => knights += 1,
            3 => {
                bishops += 1;
                colors |= 1 << ((i + (i >> 3)) & 1);
            }
            _ => return false,
        }
    }
    knights + bishops < 2 || (knights == 0 && colors != 3)
}
/// Was this position on the board twice before? Takes the moves back one by one and only counts pieces that are not where they are now.
fn thrice(s: &[u8], b: &Squares) -> bool {
    let (plies, back) = (u16_at(s, PLIES) as usize, s[REPEAT] as usize);
    let mut end = [0u8; 64]; // where the piece that stood here is now
    let (mut wrong, mut seen) = (0i32, 0);
    for (i, e) in end.iter_mut().enumerate() {
        *e = i as u8;
    }
    let mut at = plies % KEPT;
    for n in 1..=back {
        at = if at == 0 { KEPT - 1 } else { at - 1 };
        let m = u16_at(s, MOVES + at * 2) as usize;
        let (from, to) = (m & 63, m >> 6 & 63);
        let (e, stands) = (end[to] as usize & 63, end[from]);
        let p = b[e];
        wrong += (b[from] != p) as i32 - (b[to] != p) as i32;
        end[from] = e as u8;
        end[to] = stands; // nobody stands there
        if n & 1 == 0 && wrong == 0 {
            seen += 1;
            if seen == 2 {
                return true;
            }
        }
    }
    false
}

fn mine(s: &[u8], at: usize, who: &[u8; 32]) -> bool {
    // the first eight letters almost always tell
    s[at] == who[0] && s[at + 1] == who[1] && s[at..at + 32] == who[..]
}
/// how many games this person sits at
fn sits(state: &[u8], who: &[u8; 32]) -> usize {
    (0..BOARDS).filter(|i| { let s = board(state, *i); s[0] == 1 && mine(s, WHITE, who) || s[0] == 2 && (mine(s, WHITE, who) || mine(s, WHITE + 32, who)) }).count()
}
fn board(state: &[u8], i: usize) -> &[u8] {
    &state[TOP + i * BOARD..TOP + (i + 1) * BOARD]
}
fn count(state: &mut [u8], at: usize) {
    let n = u32_at(state, at).wrapping_add(1);
    put_u32(state, at, n);
}

/// one more game for a player. The row starts at a place made from the key. When 16 rows are taken, the one with the fewest games goes
fn ladder(rows: &mut [u8], who: &[u8], what: usize) {
    let home = (who[0] as usize | (who[1] as usize) << 8) % ROWS;
    let (mut best, mut few) = (0, u32::MAX);
    for n in 0..16 {
        let at = (home + n) % ROWS * ROW;
        let r = &rows[at..at + ROW];
        let games = u16_at(r, 32) as u32 + u16_at(r, 34) as u32 + u16_at(r, 36) as u32;
        if games > 0 && r[0] == who[0] && r[..32] == who[..32] {
            best = at;
            break;
        }
        if games < few {
            (best, few) = (at, games);
        }
    }
    let r = &mut rows[best..best + ROW];
    if r[..32] != who[..32] {
        r[..32].copy_from_slice(&who[..32]);
        r[32..].fill(0);
    }
    let n = u16_at(r, 32 + what * 2).saturating_add(1);
    put_u16(r, 32 + what * 2, n);
}
/// the game is over. It counts when it ended on the board, or when both made five moves
fn finish(state: &mut [u8], i: usize, result: u8, how: u8) {
    let (boards, rows) = state.split_at_mut(LADDER);
    let s = &mut boards[TOP + i * BOARD..TOP + (i + 1) * BOARD];
    s[0] = 3;
    s[OFFER] = 0;
    s[HOW] = how;
    let counts = how <= 5 || u16_at(s, PLIES) >= REAL;
    s[RESULT] = if counts { result } else { 0 };
    s[COUNTED] = counts as u8;
    if counts {
        let (white, black) = match result {
            1 => (0, 2),
            2 => (2, 0),
            _ => (1, 1),
        };
        ladder(rows, &s[WHITE..WHITE + 32], white);
        ladder(rows, &s[WHITE + 32..WHITE + 64], black);
    }
    if how == 1 {
        count(state, 8);
    }
}
/// whoever did not move in time loses. Against a king alone it is a draw, because that king could never have won
fn time_over(state: &mut [u8], i: usize) {
    let s = board(state, i);
    let late = s[TURN];
    let foe = if late == 0 { 8 } else { 0 };
    let alone = !s[SQUARES..SQUARES + 64].iter().any(|&p| p != 0 && p & 8 == foe && kind(p) != 6);
    finish(state, i, if alone { 3 } else { 2 - late }, 8);
}
/// a board for a new game: a free one, then the one that was over first, then a game nobody came back to for a day,
/// then what waits for an hour without a real game on it
fn find(state: &mut [u8], who: &[u8; 32], now: i64) -> Result<usize, u64> {
    let (mut best, mut rank, mut oldest) = (0, 9, 0);
    for i in 0..BOARDS {
        let s = board(state, i);
        let last = i64_at(s, LAST);
        let r = match s[0] {
            0 => {
                (best, rank) = (i, 0);
                break;
            }
            3 => 1,
            2 if now >= last + DAY => 2,
            1 if now >= last + HOUR && !mine(s, WHITE, who) => 3,
            2 if now >= last + HOUR && u16_at(s, PLIES) < 4 => 4,
            _ => continue,
        };
        if r < rank || (r == rank && last < oldest) {
            (best, rank, oldest) = (i, r, last);
        }
    }
    match rank {
        9 => return Err(FULL),
        2 => time_over(state, best),
        _ => {}
    }
    Ok(best)
}

/// plays the move on board i, writes it down, and looks whether the game is over
fn act(state: &mut [u8], i: usize, m: &[u8], now: i64) -> Result<(), u64> {
    let (from, to, new) = (m[0], m[1], m[2]);
    if from > 63 || to > 63 || new > 5 {
        return Err(BAD);
    }
    let s = &mut state[TOP + i * BOARD..TOP + (i + 1) * BOARD];
    let mut g = Place { b: [0; 64], black: s[TURN] == 1, castle: s[CASTLE], ep: s[EP] };
    g.b.copy_from_slice(&s[SQUARES..SQUARES + 64]);
    let pawn = kind(g.b[from as usize]) == 1;
    let (took, fresh) = play(&mut g, from as usize, to as usize, new)?;
    let plies = u16_at(s, PLIES);
    s[SQUARES..SQUARES + 64].copy_from_slice(&g.b);
    put_u16(s, MOVES + plies as usize % KEPT * 2, from as u16 | (to as u16) << 6 | (new as u16) << 12 | (took as u16) << 15);
    put_u16(s, PLIES, plies + 1);
    s[HALF] = if took || pawn { 0 } else { s[HALF] + 1 };
    s[REPEAT] = if fresh { 0 } else { s[REPEAT] + 1 };
    // going on with the game is a no to an offer of the other one
    if s[OFFER] == 2 - s[TURN] {
        s[OFFER] = 0;
    }
    s[TURN] = g.black as u8;
    s[CASTLE] = g.castle;
    s[EP] = g.ep;
    put_i64(s, LAST, now);
    let (check, more) = look(&g);
    let how = match (more, check) {
        (false, true) => 1,
        (false, false) => 2,
        _ if poor(&g.b) => 5,
        _ if s[HALF] >= 100 => 4,
        _ if s[REPEAT] >= 8 && thrice(s, &g.b) => 3,
        _ => 0,
    };
    count(state, 4);
    if how != 0 {
        finish(state, i, if how > 1 { 3 } else if g.black { 1 } else { 2 }, how);
    }
    Ok(())
}

fn run(c: entry::Call) -> Result<(), u64> {
    let (state, who) = (c.state, &c.who);
    let now = entry::seconds()?;
    if let [1, m @ ..] = c.data {
        if m.len() != 3 {
            return Err(BAD);
        }
        if sits(state, who) >= MOST {
            return Err(ENOUGH);
        }
        let i = find(state, who, now)?;
        let game = u32_at(state, 0).wrapping_add(1);
        put_u32(state, 0, game);
        let s = &mut state[TOP + i * BOARD..TOP + (i + 1) * BOARD];
        s.fill(0);
        s[0] = 1;
        s[CASTLE] = 15;
        s[EP] = 255;
        put_u32(s, GAME, game);
        put_i64(s, STARTED, now);
        s[WHITE..WHITE + 32].copy_from_slice(who);
        s[SQUARES..SQUARES + 64].copy_from_slice(&START);
        return act(state, i, m, now);
    }
    // everything else names a board and the game on it, so nothing late can land in another game
    let (&[what, i, a, b, c2, d], rest) = c.data.split_first_chunk::<6>().ok_or(BAD)?;
    let i = i as usize;
    if i >= BOARDS || !(2..=5).contains(&what) || rest.len() != if what == 2 { 3 } else { 0 } {
        return Err(BAD);
    }
    let s = board(state, i);
    if s[0] == 0 || u32_at(s, GAME) != u32::from_le_bytes([a, b, c2, d]) {
        return Err(GONE);
    }
    if s[0] == 3 {
        return Err(OVER);
    }
    let (white, black) = (mine(s, WHITE, who), s[0] == 2 && mine(s, WHITE + 32, who));
    if s[0] == 1 {
        return match what {
            2 if white => Err(SELF),
            2 => {
                if sits(state, who) >= MOST {
                    return Err(ENOUGH);
                }
                let s = &mut state[TOP + i * BOARD..TOP + (i + 1) * BOARD];
                s[0] = 2;
                s[WHITE + 32..WHITE + 64].copy_from_slice(who);
                act(state, i, rest, now)
            }
            _ if !white => Err(TAKEN),
            3 => {
                state[TOP + i * BOARD..TOP + (i + 1) * BOARD].fill(0);
                Ok(())
            }
            _ => Err(ALONE),
        };
    }
    if !white && !black {
        return Err(TAKEN);
    }
    let (me, turn, last) = (black as u8, s[TURN], i64_at(s, LAST));
    match what {
        2 if me != turn => Err(TURN_NO),
        2 => act(state, i, rest, now),
        3 => {
            finish(state, i, 2 - me, 7);
            Ok(())
        }
        4 => match state[TOP + i * BOARD + OFFER] {
            0 => {
                state[TOP + i * BOARD + OFFER] = 1 + me;
                Ok(())
            }
            o if o == 1 + me => Err(OFFERED),
            _ => {
                finish(state, i, 3, 6);
                Ok(())
            }
        },
        _ if me == turn => Err(YOURS),
        _ if now < last + DAY => Err(EARLY),
        _ => {
            time_over(state, i);
            Ok(())
        }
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
