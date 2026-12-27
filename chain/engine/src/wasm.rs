//! What JavaScript can call. Numbers in, numbers out. See docs/CHAIN-API.md.
use crate::{apps, chain::{Block, Chain, Wrong}, quantum as q};
use std::{cell::RefCell, collections::BTreeMap};

// Nothing on a chain may depend on a random number. LiteSVM asks once, for a test wallet we don't use.
#[cfg(target_family = "wasm")]
mod fixed_random {
    fn fixed(dest: &mut [u8]) {
        for (i, b) in dest.iter_mut().enumerate() {
            *b = (i as u8).wrapping_mul(31).wrapping_add(7);
        }
    }
    fn v02(dest: &mut [u8]) -> Result<(), getrandom_02::Error> {
        fixed(dest);
        Ok(())
    }
    getrandom_02::register_custom_getrandom!(v02);
    #[no_mangle]
    unsafe extern "Rust" fn __getrandom_v03_custom(dest: *mut u8, len: usize) -> Result<(), getrandom_03::Error> {
        fixed(std::slice::from_raw_parts_mut(dest, len));
        Ok(())
    }
}

#[derive(Default)]
struct All {
    chains: BTreeMap<u32, Chain>,
    last_id: u32,
    out: Vec<u8>,
    why: Vec<u8>,
}
thread_local! {
    static ALL: RefCell<All> = RefCell::new(All::default());
    static ERR: RefCell<String> = const { RefCell::new(String::new()) };
}
fn all<T>(f: impl FnOnce(&mut All) -> T) -> T {
    ALL.with(|a| f(&mut a.borrow_mut()))
}
fn say(text: impl Into<String>) {
    ERR.with(|e| *e.borrow_mut() = text.into());
}
unsafe fn input<'a>(p: *const u8, len: usize) -> &'a [u8] {
    if p.is_null() || len == 0 { &[] } else { std::slice::from_raw_parts(p, len) }
}
fn add(a: &mut All, made: Result<Chain, String>) -> u32 {
    match made {
        Ok(c) => {
            a.last_id += 1;
            a.chains.insert(a.last_id, c);
            say("");
            a.last_id
        }
        Err(e) => {
            say(e);
            0
        }
    }
}

const MOST: usize = 64 << 20;
#[no_mangle]
pub extern "C" fn take(len: usize) -> *mut u8 {
    if len > MOST {
        return std::ptr::null_mut();
    }
    let mut v = Vec::<u8>::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}
/// # Safety
/// only for memory that came from `take` with the same length
#[no_mangle]
pub unsafe extern "C" fn give(p: *mut u8, len: usize) {
    if !p.is_null() {
        drop(Vec::from_raw_parts(p, 0, len.max(1)));
    }
}
#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    all(|a| a.out.as_ptr())
}
#[no_mangle]
pub extern "C" fn out_len() -> usize {
    all(|a| a.out.len())
}
#[no_mangle]
pub extern "C" fn err_ptr() -> *const u8 {
    ERR.with(|e| e.borrow().as_ptr())
}
#[no_mangle]
pub extern "C" fn err_len() -> usize {
    ERR.with(|e| e.borrow().len())
}
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn open(p: *const u8, len: usize) -> u32 {
    std::panic::set_hook(Box::new(|i| say(i.to_string())));
    let cfg = input(p, len);
    all(|a| add(a, Chain::open(cfg)))
}
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn fork(id: u32, p: *const u8, len: usize) -> u32 {
    let cfg = input(p, len);
    all(|a| {
        let made = a.chains.get(&id).ok_or_else(|| "There is no such chain.".to_string()).and_then(|c| c.fork(cfg));
        add(a, made)
    })
}
#[no_mangle]
pub extern "C" fn drop_chain(id: u32) {
    all(|a| a.chains.remove(&id));
}
/// 0 = ok, 1 = no such chain
#[no_mangle]
pub extern "C" fn chain_id(id: u32) -> u32 {
    all(|a| {
        let Some(c) = a.chains.get(&id) else { return 1 };
        a.out = c.id.to_vec();
        0
    })
}
/// a second copy of a chain with all of its state. 0 = no such chain
#[no_mangle]
pub extern "C" fn copy(id: u32) -> u32 {
    all(|a| {
        let made = a.chains.get(&id).cloned().ok_or_else(|| "There is no such chain.".to_string());
        add(a, made)
    })
}
/// 0 = the block is in out, 1 = no such chain or an unreadable list
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn make(id: u32, time_ms: i64, p: *const u8, len: usize) -> u32 {
    make_for(id, time_ms, input(p, len), None)
}
/// like `make`, for a browser: the bytes start with its key. The end of the block is left empty for its signature: 2,420 bytes, or 64 on a chain that has not switched
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn make_by(id: u32, time_ms: i64, p: *const u8, len: usize) -> u32 {
    let bytes = input(p, len);
    let Some((key, list)) = bytes.split_first_chunk::<32>() else {
        say("The key of the maker is missing.");
        return 1;
    };
    make_for(id, time_ms, list, Some(*key))
}
fn make_for(id: u32, time_ms: i64, bytes: &[u8], maker: Option<[u8; 32]>) -> u32 {
    all(|a| {
        a.out.clear();
        a.why = b"[]".to_vec();
        let Some(c) = a.chains.get_mut(&id) else {
            say("There is no such chain.");
            return 1;
        };
        let Some(txs) = split(bytes) else {
            say("The list of actions is unreadable.");
            return 1;
        };
        let (block, why) = c.make(time_ms, txs, maker);
        a.out = block.encode();
        let why: Vec<_> = why
            .into_iter()
            .map(|w| match w {
                Ok(None) => serde_json::json!({ "ok": true }),
                Ok(Some(units)) => serde_json::json!({ "ok": true, "units": units }),
                Err(e) => serde_json::json!({ "ok": false, "error": e }),
            })
            .collect();
        a.why = serde_json::Value::Array(why).to_string().into_bytes();
        0
    })
}
#[no_mangle]
pub extern "C" fn why() -> u32 {
    all(|a| {
        a.out = a.why.clone();
        0
    })
}
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn check(id: u32, p: *const u8, len: usize) -> u32 {
    let bytes = input(p, len);
    let done = all(|a| {
        let c = a.chains.get_mut(&id).ok_or((Wrong::Shape, "There is no such chain.".to_string()))?;
        let b = Block::decode(bytes).ok_or((Wrong::Shape, "The block is unreadable.".to_string()))?;
        let done = c.check(b);
        if let Err((Wrong::File(print), _)) = &done {
            a.out = print.to_vec();
        }
        done
    });
    match done {
        Ok(()) => 0,
        Err((w, e)) => {
            say(e);
            w.number()
        }
    }
}
/// 0 = ok, 1 = no such chain or this chain does not have the app
#[no_mangle]
pub extern "C" fn read(id: u32, app: u32) -> u32 {
    all(|a| {
        let Some(d) = a.chains.get(&id).and_then(|c| c.read(app as usize)) else { return 1 };
        a.out = d;
        0
    })
}
/// every new app of this chain, see `App::row`. 1 = no such chain
#[no_mangle]
pub extern "C" fn apps(id: u32) -> u32 {
    all(|a| {
        let Some(d) = a.chains.get(&id).map(|c| c.list()) else { return 1 };
        a.out = d;
        0
    })
}
/// Solana's programs on this chain, see `World::about`. 1 = it has none
#[no_mangle]
pub extern "C" fn world(id: u32) -> u32 {
    all(|a| {
        let Some(d) = a.chains.get(&id).and_then(|c| c.world()).map(|w| w.about()) else { return 1 };
        a.out = d;
        0
    })
}
/// an account of Solana's programs (its address is 32 bytes), see `World::account`. 1 = there is none
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn account(id: u32, p: *const u8, len: usize) -> u32 {
    let key = <[u8; 32]>::try_from(input(p, len));
    all(|a| {
        let Some(d) = a.chains.get(&id).and_then(|c| c.world()).zip(key.ok()).and_then(|(w, k)| w.account(&k)) else { return 1 };
        a.out = d;
        0
    })
}
/// the addresses of all accounts of one program. 1 = this chain has none of Solana's programs
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn owned(id: u32, p: *const u8, len: usize) -> u32 {
    let key = <[u8; 32]>::try_from(input(p, len));
    all(|a| {
        let Some(d) = a.chains.get(&id).and_then(|c| c.world()).zip(key.ok()).map(|(w, k)| w.owned(&k)) else { return 1 };
        a.out = d;
        0
    })
}
/// keeps the program of an app in memory. 0 = its fingerprint is in out, 1 = too big
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn file(p: *const u8, len: usize) -> u32 {
    let kept = apps::keep(input(p, len));
    all(|a| {
        let Some(print) = kept else { return 1 };
        a.out = print.to_vec();
        0
    })
}
/// would a chain take in this program? 0 = yes, 1 = no, and err says why
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn look(p: *const u8, len: usize) -> u32 {
    match apps::look(input(p, len)) {
        Ok(()) => 0,
        Err(e) => {
            say(e);
            1
        }
    }
}
/// the gas of this chain and the fuel of one key. 0 = it is in out, 1 = no such chain, or it has no gas
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn fuel(id: u32, p: *const u8, len: usize) -> u32 {
    let key = <[u8; 32]>::try_from(input(p, len));
    all(|a| {
        let Some(d) = a.chains.get(&id).zip(key.ok()).and_then(|(c, k)| c.fuel(&k)) else { return 1 };
        a.out = d;
        0
    })
}
/// How it stands with the quantum-safe signatures: first block u64, blocks that wait for one u32, keys u32, Fork's address 32. 1 = not yet
#[no_mangle]
pub extern "C" fn quantum(id: u32) -> u32 {
    all(|a| {
        let Some(d) = a.chains.get(&id).and_then(|c| c.quantum()) else { return 1 };
        a.out = d;
        0
    })
}
/// The signature of the newest block, when it comes after it. 0 = now no block waits for one
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn finish(id: u32, p: *const u8, len: usize) -> u32 {
    let signature = input(p, len);
    all(|a| !a.chains.get_mut(&id).is_some_and(|c| c.finish(signature)) as u32)
}
/// the quantum-safe key of an address (32 bytes). 1 = it has none on this chain
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn key(id: u32, p: *const u8, len: usize) -> u32 {
    let address = <[u8; 32]>::try_from(input(p, len));
    all(|a| {
        let Some(d) = a.chains.get(&id).zip(address.ok()).and_then(|(c, k)| c.key(&k)) else { return 1 };
        a.out = d;
        0
    })
}
/// public key 1312, signature 2420, address 32, message: 1 = the signature is right
/// # Safety
/// `p` and `len` must be memory from `take`
#[no_mangle]
pub unsafe extern "C" fn proves(p: *const u8, len: usize) -> u32 {
    let b = input(p, len);
    let Some((key, b)) = b.split_at_checked(q::KEY) else { return 0 };
    let Some((signature, b)) = b.split_at_checked(q::SIGNATURE) else { return 0 };
    let Some((address, message)) = b.split_first_chunk::<32>() else { return 0 };
    q::verify(key, signature, address, message) as u32
}
fn split(b: &[u8]) -> Option<Vec<&[u8]>> {
    let (mut at, mut v) = (0usize, vec![]);
    while at < b.len() {
        let l = u32::from_le_bytes(b.get(at..at.checked_add(4)?)?.try_into().ok()?) as usize;
        at += 4;
        v.push(b.get(at..at.checked_add(l)?)?);
        at += l;
    }
    Some(v)
}
