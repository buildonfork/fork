//! Crown: one person holds it. Anybody else can take it.
//! State: holder 32, since which block u64, how often it was taken u64
#![no_std]
#[macro_use]
mod entry;

app!(run, 48);
unsafe fn run(c: entry::Call) -> Result<(), u64> {
    if c.data != [1] {
        return Err(entry::BAD);
    }
    let holder = c.state as *mut [u64; 4];
    if *holder == c.who {
        return Err(10); // you already hold it
    }
    *holder = c.who;
    *(c.state.add(32) as *mut u64) = entry::block()?;
    entry::add_one(c.state.add(40))
}
