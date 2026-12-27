//! Wall: 64 x 64 tiles. Anybody can give a tile a color.
//! State: how many colors u8, 7 empty bytes, how often it was painted u64, 4096 tiles (255 = the original picture)
#![no_std]
#[macro_use]
mod entry;

app!(run, 16 + 64 * 64);
unsafe fn run(c: entry::Call) -> Result<(), u64> {
    let [2, x, y, color] = *c.data else { return Err(entry::BAD) };
    if x > 63 || y > 63 {
        return Err(21); // no such tile
    }
    if color >= *c.state {
        return Err(22); // no such color
    }
    let tile = c.state.add(16 + y as usize * 64 + x as usize);
    if *tile == color {
        return Err(20); // it already has that color
    }
    *tile = color;
    entry::add_one(c.state.add(8))
}
