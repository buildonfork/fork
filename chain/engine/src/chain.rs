//! One chain: its settings, its state, and the rules for a block.
use {
    crate::apps::{self, App, MOST_APPS, MOST_STATE, MOST_UNITS},
    crate::quantum,
    crate::world::{self, World},
    litesvm::LiteSVM,
    sha2::{Digest, Sha256},
    solana_account::{Account, ReadableAccount},
    solana_address::Address,
    solana_clock::Clock,
    solana_signature::Signature,
    solana_transaction::Transaction,
    std::{collections::{BTreeMap, BTreeSet}, rc::Rc},
};

pub type H = [u8; 32];
pub fn sha(parts: &[&[u8]]) -> H {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}
pub fn hex(h: &H) -> String {
    h.iter().map(|b| format!("{b:02x}")).collect()
}

const APPS: [&str; 8] = ["crown", "wall", "names", "vote", "fuel", "apps", "keys", "solana"];
const CODE: [&[u8]; 4] = [include_bytes!("../../apps/built/crown.so"), include_bytes!("../../apps/built/wall.so"), include_bytes!("../../apps/built/names.so"), include_bytes!("../../apps/built/vote.so")];
/// the apps that settings can name. The vote app came later: every chain has it, and its state appears with the first vote,
/// so all older blocks keep their fingerprints
const NAMED: usize = 3;
const VOTE: usize = 3;
/// fuel is no program: the engine counts it itself, because it pays for the actions of all apps
const FUEL: usize = 4;
/// `apps` is no program either: it takes in new apps
const ADD: usize = 5;
/// `keys` is no program: it gives a person their quantum-safe key, and it switches a chain over
const KEYS: usize = 6;
/// `solana` is no program: behind its actions stands a whole transaction of Solana, see world.rs
const SOLANA: usize = 7;
/// new apps are 16, 17, 18, ... in the order they came
pub const NEW: usize = 16;
const TILES: usize = 64 * 64;
const NAMES: usize = 1024;
/// what every account starts an action with. It has no value: it is only there because Solana's engine asks for a fee
pub const LAMPORTS: u64 = 1_000_000_000;
const DAY: i64 = 86_400_000;
/// one block never holds more than this
const MOST_TXS: usize = 4096;
/// computing of all new apps in one block
const MOST_BLOCK_UNITS: u64 = 4_000_000;
const MOST_SETTINGS: usize = 16 * 1024;
/// bytes of actions in one block with the new signatures
const MOST_BYTES: usize = 240_000;
/// new keys on one chain
const MOST_KEYS: usize = 20_000;
/// so many blocks in a row may leave their signature to a later one
const MOST_OPEN: u32 = 63;

fn program(app: usize) -> Address {
    Address::new_from_array(sha(&[b"fork app ", APPS[app].as_bytes()]))
}
fn state_address(app: usize) -> Address {
    Address::new_from_array(sha(&[b"fork state ", APPS[app].as_bytes()]))
}
fn first_state(app: usize, colors: u8) -> Vec<u8> {
    match app {
        0 => vec![0; 48],
        1 => {
            let mut d = vec![0u8; 16];
            d[0] = colors;
            d.resize(16 + TILES, 255);
            d
        }
        2 => vec![0; 8 + NAMES * 49],
        _ => vec![0; 40 + 32 * 168 + 8192 * 18],
    }
}

/// The fingerprint of the full state. 256 drawers: only drawers that changed are counted again.
#[derive(Clone)]
struct State {
    leaves: Vec<BTreeMap<H, H>>,
    drawers: Vec<H>,
    dirty: BTreeSet<usize>,
}
impl State {
    fn new() -> Self {
        Self { leaves: vec![BTreeMap::new(); 256], drawers: vec![sha(&[]); 256], dirty: BTreeSet::new() }
    }
    fn put(&mut self, key: H, leaf: Option<H>) {
        let d = sha(&[&key])[0] as usize;
        match leaf {
            Some(l) => self.leaves[d].insert(key, l),
            None => self.leaves[d].remove(&key),
        };
        self.dirty.insert(d);
    }
    fn root(&mut self) -> H {
        for d in std::mem::take(&mut self.dirty) {
            let mut h = Sha256::new();
            for (k, v) in &self.leaves[d] {
                h.update(k);
                h.update(v);
            }
            self.drawers[d] = h.finalize().into();
        }
        let mut h = Sha256::new();
        for d in &self.drawers {
            h.update(d);
        }
        h.finalize().into()
    }
}

/// The coin that is the gas of this chain, what was burned for whom, and which burns were counted
#[derive(Clone)]
struct Fuel {
    mint: H,
    /// base units of the coin for one action
    price: u64,
    /// the only key that may add fuel
    admin: H,
    total: u64,
    /// base units that are left on each key
    left: BTreeMap<H, u64>,
    /// a hash of the Solana signature of every burn
    burns: BTreeSet<H>,
}
fn left_slot(key: &H) -> H {
    sha(&[b"fork fuel", key])
}

#[derive(Clone, Copy)]
struct Person {
    last: u64,
    day: i64,
    used: u32,
}

pub struct Block {
    n: u64,
    time: i64,
    parent: H,
    txs: Vec<Vec<u8>>,
    /// what every action did: how much computing it used, every log line
    receipts: H,
    /// the fingerprint of the full state after this block
    state: H,
    hash: H,
    /// the browser that made this block. None: Fork's server made it
    maker: Option<H>,
    /// the signature under the hash
    seal: Seal,
}
/// what stands behind the maker of a block
pub enum Seal {
    /// before the switch, a block of Fork's server: nothing. After it: a later block of the same maker signs for this one
    None,
    /// before the switch, a block of a browser
    Old([u8; 64]),
    New(Box<[u8; quantum::SIGNATURE]>),
}
impl Block {
    fn make_hash(&self) -> H {
        let mut t = Sha256::new();
        for x in &self.txs {
            t.update((x.len() as u32).to_le_bytes());
            t.update(x);
        }
        let txs: H = t.finalize().into();
        let maker: &[u8] = self.maker.as_ref().map_or(&[], |m| m);
        sha(&[&self.n.to_le_bytes(), &self.time.to_le_bytes(), &self.parent, &txs, &self.receipts, &self.state, maker])
    }
    pub fn encode(&self) -> Vec<u8> {
        let mut o = vec![];
        o.extend(self.n.to_le_bytes());
        o.extend(self.time.to_le_bytes());
        for h in [&self.parent, &self.receipts, &self.state, &self.hash] {
            o.extend(h);
        }
        o.extend((self.txs.len() as u32).to_le_bytes());
        for t in &self.txs {
            o.extend((t.len() as u32).to_le_bytes());
            o.extend(t);
        }
        if let Some(key) = &self.maker {
            o.extend(key);
        }
        match &self.seal {
            Seal::None => {}
            Seal::Old(s) => o.extend(s),
            Seal::New(s) => o.extend(s.iter()),
        }
        o
    }
    pub fn decode(b: &[u8]) -> Option<Self> {
        let mut at = 0usize;
        let mut take = |n: usize| -> Option<&[u8]> {
            let s = b.get(at..at.checked_add(n)?)?;
            at += n;
            Some(s)
        };
        let n = u64::from_le_bytes(take(8)?.try_into().ok()?);
        let time = i64::from_le_bytes(take(8)?.try_into().ok()?);
        let mut hs = [[0u8; 32]; 4];
        for h in hs.iter_mut() {
            h.copy_from_slice(take(32)?);
        }
        let count = u32::from_le_bytes(take(4)?.try_into().ok()?) as usize;
        if count > MOST_TXS {
            return None;
        }
        let mut txs = vec![];
        for _ in 0..count {
            let l = u32::from_le_bytes(take(4)?.try_into().ok()?) as usize;
            txs.push(take(l)?.to_vec());
        }
        const FORK: usize = quantum::SIGNATURE;
        const BROWSER: usize = 32 + quantum::SIGNATURE;
        let rest = &b[at..];
        let maker: Option<H> = if matches!(rest.len(), 32 | 96 | BROWSER) { Some(rest[..32].try_into().ok()?) } else { None };
        let seal = match rest.len() {
            0 | 32 => Seal::None,
            96 => Seal::Old(rest[32..].try_into().ok()?),
            FORK | BROWSER => Seal::New(Box::new(rest[rest.len() - quantum::SIGNATURE..].try_into().ok()?)),
            _ => return None,
        };
        Some(Self { n, time, parent: hs[0], txs, receipts: hs[1], state: hs[2], hash: hs[3], maker, seal })
    }
}

#[derive(Clone, Copy)]
pub enum Wrong { Shape, Order, Parent, Hash, Receipts, State, Action, Maker, File(H) }
impl Wrong {
    pub fn number(&self) -> u32 {
        match self {
            Wrong::Shape => 1,
            Wrong::Order => 2,
            Wrong::Parent => 3,
            Wrong::Hash => 4,
            Wrong::Receipts => 5,
            Wrong::State => 6,
            Wrong::Action => 7,
            Wrong::Maker => 8,
            Wrong::File(_) => 9,
        }
    }
}
/// why an action does not work
enum No {
    Say(String),
    /// the program with this fingerprint is not in memory
    File(H),
}
impl From<world::Fail> for No {
    fn from(f: world::Fail) -> Self {
        match f {
            world::Fail::Say(t) => No::Say(t),
            world::Fail::File(h) => No::File(h),
        }
    }
}
impl From<String> for No {
    fn from(t: String) -> Self {
        No::Say(t)
    }
}
impl From<&str> for No {
    fn from(t: &str) -> Self {
        No::Say(t.into())
    }
}
/// what happened to an action: how much computing a new app used (None for the old ones), or why it was left out
pub type Answer = Result<Option<u64>, String>;

struct Settings {
    free: u32,
    colors: u8,
    apps: [bool; 3],
    parent: Option<(u64, String)>,
    /// the fingerprint of the key that signs the blocks of Fork's server
    quantum: Option<H>,
}
impl Settings {
    fn read(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MOST_SETTINGS {
            return Err("The settings are too long.".into());
        }
        let v: serde_json::Value = serde_json::from_slice(bytes).map_err(|_| "The settings are not readable JSON.")?;
        if v["v"].as_u64() != Some(1) {
            return Err("The settings have an unknown version.".into());
        }
        let free = v["free"].as_u64().and_then(|n| u32::try_from(n).ok()).ok_or("\"free\" must be a whole number.")?;
        let colors = v["colors"].as_u64().filter(|n| (2..=254).contains(n)).ok_or("\"colors\" must be from 2 to 254.")? as u8;
        let mut apps = [false; 3];
        for a in v["apps"].as_array().ok_or("\"apps\" must be a list.")? {
            let i = APPS[..NAMED].iter().position(|n| a.as_str() == Some(n)).ok_or("There is an unknown app in the settings.")?;
            apps[i] = true;
        }
        let parent = match &v["parent"] {
            serde_json::Value::Null => None,
            p => Some((p["block"].as_u64().ok_or("The parent block is missing.")?, p["hash"].as_str().ok_or("The parent hash is missing.")?.to_string())),
        };
        let quantum = match &v["quantum"] {
            serde_json::Value::Null => None,
            q => Some(q.as_str().and_then(print).ok_or("\"quantum\" must be a fingerprint.")?),
        };
        Ok(Self { free, colors, apps, parent, quantum })
    }
}

/// 64 small letters and numbers
fn print(t: &str) -> Option<H> {
    let mut h = [0; 32];
    if t.len() != 64 || !t.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) {
        return None;
    }
    for (i, b) in h.iter_mut().enumerate() {
        *b = u8::from_str_radix(&t[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(h)
}

/// An action that has the right shape. The layout is fixed, so there is only one way to write each action.
struct Action<'a> {
    signature: &'a [u8],
    message: &'a [u8],
    signer: H,
    program: H,
    state: H,
    number: u64,
    data: &'a [u8],
    /// without what stands behind it: exactly a transaction of Solana
    plain: &'a [u8],
    /// the public key, only in an action of `keys`
    key: Option<&'a [u8]>,
    /// the new signature
    seal: Option<&'a [u8]>,
    /// only in an action of `solana`: the transaction. Its fingerprint is in the data, so the signature covers it
    more: &'a [u8],
}
const DATA_AT: usize = 203;
impl<'a> Action<'a> {
    /// 1 signature | 1 signer, 0 and 1 read only | 3 accounts | chain and number | 1 instruction: program 2, accounts 0 and 1, data.
    /// Behind it: nothing, or the new signature, or a public key and the new signature
    fn read(raw: &'a [u8]) -> Option<Self> {
        const SIGNED: usize = quantum::SIGNATURE;
        const KEYED: usize = quantum::KEY + quantum::SIGNATURE;
        let end = DATA_AT + *raw.get(DATA_AT - 1)? as usize;
        let (b, rest) = raw.split_at_checked(end)?;
        let shape = b[0] == 1 && b[65..69] == [1, 0, 1, 3] && b[197..202] == [1, 2, 2, 0, 1] && end <= DATA_AT + 127;
        if !shape {
            return None;
        }
        let solana = ADDRESSES.with(|l| l[SOLANA].0 == b[133..165]);
        let (key, seal, more) = match rest.len() {
            n if solana => {
                let (more, seal) = rest.split_at(n.checked_sub(SIGNED).filter(|n| (1..=world::MOST_TX).contains(n))?);
                if b[DATA_AT..].len() != 33 || b[DATA_AT + 1..] != sha(&[more]) {
                    return None;
                }
                (None, Some(seal), more)
            }
            0 => (None, None, &rest[..0]),
            SIGNED => (None, Some(rest), &rest[..0]),
            KEYED => (Some(&rest[..quantum::KEY]), Some(&rest[quantum::KEY..]), &rest[..0]),
            _ => return None,
        };
        Some(Self { data: &b[DATA_AT..], plain: b, key, seal, more, signature: &b[1..65], message: &b[65..], signer: b[69..101].try_into().ok()?, program: b[133..165].try_into().ok()?, state: b[101..133].try_into().ok()?, number: u64::from_le_bytes(b[189..197].try_into().ok()?) })
    }
    fn chain(&self) -> &[u8] {
        &self.message[100..124]
    }
}

#[derive(Clone)]
pub struct Chain {
    pub id: H,
    svm: LiteSVM,
    state: State,
    people: BTreeMap<H, Person>,
    free: u32,
    apps: [bool; 3],
    /// the vote app has a state
    votes: bool,
    fuel: Option<Fuel>,
    /// the apps that came in through a block, and the only key that may add one
    added: Vec<App>,
    apps_admin: Option<H>,
    /// Solana's programs and accounts, once Fork has opened them
    world: Option<Box<World>>,
    /// The quantum-safe keys, by address
    keys: BTreeMap<H, Rc<[u8]>>,
    /// the address whose key signs the blocks of Fork's server. From then on nothing else than new signatures is good
    guard: Option<H>,
    /// the fingerprint the settings ask for
    wants: Option<H>,
    /// the first block with new signatures. 0 = from the start
    since: Option<u64>,
    /// blocks at the end that wait for the signature of a later one, and who has to give it
    open: (u32, Option<H>),
    /// actions of this block that worked
    done: usize,
    /// new apps with a state that is not in the fingerprint yet. A big state is counted once per block, not once per action
    changed: BTreeSet<usize>,
    /// computing of the new apps in this block
    units: u64,
    /// this block is made by a browser, not by Fork's server
    by_browser: bool,
    head: u64,
    head_hash: H,
    head_time: i64,
}
thread_local! {
    /// program and state of the built-in apps
    static ADDRESSES: Vec<(H, H)> = (0..APPS.len()).map(|a| (program(a).to_bytes(), state_address(a).to_bytes())).collect();
    /// Loading the apps takes a while, so it happens once and every chain starts from a copy. LiteSVM looks at no signature: `act` has done that before
    static BASE: LiteSVM = {
        let mut svm = LiteSVM::new().with_sigverify(false).with_blockhash_check(false).with_transaction_history(0);
        for (a, code) in CODE.iter().enumerate() {
            svm.add_program(program(a), code).expect("the built-in apps load");
        }
        svm
    };
}

impl Chain {
    pub fn open(cfg: &[u8]) -> Result<Self, String> {
        let s = Settings::read(cfg)?;
        if s.parent.is_some() {
            return Err("This chain has a parent. Fork it from there.".into());
        }
        let id = sha(&[b"fork chain v1", cfg]);
        let mut c = Self { id, svm: BASE.with(|b| b.clone()), state: State::new(), people: BTreeMap::new(), free: 0, apps: [false; 3], votes: false, fuel: None, added: vec![], apps_admin: None, world: None, keys: BTreeMap::new(), guard: None, wants: None, since: None, open: (0, None), done: 0, changed: BTreeSet::new(), units: 0, by_browser: false, head: 0, head_hash: id, head_time: 0 };
        c.settle(&s)?;
        Ok(c)
    }
    pub fn fork(&self, cfg: &[u8]) -> Result<Self, String> {
        let s = Settings::read(cfg)?;
        let (block, hash) = s.parent.as_ref().ok_or("A fork needs a parent in its settings.")?;
        if *block != self.head || *hash != hex(&self.head_hash) {
            return Err("The parent chain is not at the block that the settings name.".into());
        }
        let mut c = self.clone();
        c.id = sha(&[b"fork from", &self.head_hash, cfg]);
        c.head_hash = c.id;
        c.settle(&s)?;
        Ok(c)
    }
    /// takes over the settings. Apps that are already there keep their state
    fn settle(&mut self, s: &Settings) -> Result<(), String> {
        self.free = s.free;
        self.apps = s.apps;
        // a fork starts with its own blocks, and what its parent left open is covered by the first signature
        self.open = (0, None);
        if let Some(q) = s.quantum {
            if self.guard.is_some_and(|g| self.keys.get(&g).is_none_or(|k| sha(&[k]) != q)) {
                return Err("The parent chain has another key for the blocks of Fork's server.".into());
            }
            if self.since.is_none() {
                self.since = Some(if self.head == 0 { 0 } else { self.head + 1 });
                self.wants = Some(q);
                self.count_guard();
            }
        }
        for app in 0..NAMED {
            let mut data = match self.svm.get_account(&state_address(app)) {
                Some(a) => a.data,
                None if s.apps[app] => first_state(app, s.colors),
                None => continue,
            };
            if app == 1 {
                data[0] = s.colors;
            }
            self.write(app, data)?;
        }
        self.state.root();
        Ok(())
    }
    fn write(&mut self, app: usize, data: Vec<u8>) -> Result<(), String> {
        let account = Account { lamports: LAMPORTS, owner: program(app), data, executable: false, rent_epoch: u64::MAX };
        self.svm.set_account(state_address(app), account).map_err(|_| "The state could not be written.")?;
        self.count(app);
        Ok(())
    }
    fn empty_votes(&mut self) -> Result<(), String> {
        let account = Account { lamports: LAMPORTS, owner: program(VOTE), data: first_state(VOTE, 0), executable: false, rent_epoch: u64::MAX };
        self.svm.set_account(state_address(VOTE), account).map_err(|_| "The state could not be written.".to_string())
    }
    /// puts the state of an app into the fingerprint again
    fn count(&mut self, app: usize) {
        let (key, a) = (state_address(app).to_bytes(), self.svm.get_account(&state_address(app)));
        self.state.put(key, a.map(|a| sha(&[&key, &a.lamports.to_le_bytes(), &a.owner.to_bytes(), &(a.data.len() as u64).to_le_bytes(), &a.data])));
    }
    fn set_person(&mut self, key: H, p: Option<Person>) {
        let slot = sha(&[b"fork key", &key]);
        self.state.put(slot, p.map(|p| sha(&[&slot, &p.last.to_le_bytes(), &p.day.to_le_bytes(), &p.used.to_le_bytes()])));
        match p {
            Some(p) => self.people.insert(key, p),
            None => self.people.remove(&key),
        };
    }
    /// puts the coin, the price and the total into the fingerprint again
    fn count_gas(&mut self) {
        let slot = sha(&[b"fork gas"]);
        let leaf = self.fuel.as_ref().map(|f| sha(&[&slot, &f.mint, &f.price.to_le_bytes(), &f.admin, &f.total.to_le_bytes(), &(f.burns.len() as u64).to_le_bytes()]));
        self.state.put(slot, leaf);
    }
    fn count_left(&mut self, key: &H) {
        let slot = left_slot(key);
        let leaf = self.fuel.as_ref().and_then(|f| f.left.get(key)).map(|n| sha(&[&slot, &n.to_le_bytes()]));
        self.state.put(slot, leaf);
    }
    fn count_burn(&mut self, burn: H) {
        let there = self.fuel.as_ref().is_some_and(|f| f.burns.contains(&burn));
        self.state.put(burn, there.then(|| sha(&[&burn])));
    }
    /// goes back to how it was before a block that is wrong
    fn put_back(&mut self, old: Option<Fuel>) {
        let new = std::mem::replace(&mut self.fuel, old.clone());
        let (new_left, new_burns) = new.map(|f| (f.left, f.burns)).unwrap_or_default();
        let (old_left, old_burns) = old.map(|f| (f.left, f.burns)).unwrap_or_default();
        for key in new_left.keys().chain(old_left.keys()).filter(|k| new_left.get(*k) != old_left.get(*k)) {
            self.count_left(key);
        }
        for burn in new_burns.symmetric_difference(&old_burns) {
            self.count_burn(*burn);
        }
        self.count_gas();
    }
    /// mint 32 | price 8 | total 8 | burns 8 | left on this key 8
    pub fn fuel(&self, key: &H) -> Option<Vec<u8>> {
        let f = self.fuel.as_ref()?;
        let left = f.left.get(key).copied().unwrap_or(0);
        Some([&f.mint[..], &f.price.to_le_bytes(), &f.total.to_le_bytes(), &(f.burns.len() as u64).to_le_bytes(), &left.to_le_bytes()].concat())
    }
    /// the two actions of Fork's server: which coin is the gas, and a burn of it that Solana has finished
    fn add_fuel(&mut self, a: &Action, data: &[u8]) -> Result<(), String> {
        let admin: H = match (&self.fuel, self.votes) {
            (Some(f), _) => f.admin,
            (None, true) => self.read(VOTE).and_then(|d| d.get(..32)?.try_into().ok()).ok_or("Only Fork can add fuel.")?,
            (None, false) => self.apps_admin.or(self.guard).unwrap_or(a.signer),
        };
        if a.signer != admin {
            return Err("Only Fork can add fuel.".into());
        }
        let number = |b: &[u8]| u64::from_le_bytes(b.try_into().expect("8 bytes"));
        match (data.first(), data.len()) {
            (Some(6), 41) => {
                let price = number(&data[33..41]);
                if self.fuel.is_some() {
                    return Err("This chain already has its gas.".into());
                }
                if price == 0 {
                    return Err("The price of an action is missing.".into());
                }
                self.fuel = Some(Fuel { mint: data[1..33].try_into().expect("32 bytes"), price, admin, total: 0, left: BTreeMap::new(), burns: BTreeSet::new() });
            }
            (Some(7), 105) => {
                let (key, amount, burn): (H, u64, H) = (data[1..33].try_into().expect("32 bytes"), number(&data[33..41]), sha(&[b"fork burn", &data[41..105]]));
                let f = self.fuel.as_mut().ok_or("This chain has no gas yet.")?;
                if amount == 0 {
                    return Err("Nothing was burned.".into());
                }
                if f.burns.contains(&burn) {
                    return Err("This burn was already counted.".into());
                }
                let total = f.total.checked_add(amount).ok_or("That is too much fuel.")?;
                // never more than the total, so this fits
                *f.left.entry(key).or_insert(0) += amount;
                f.total = total;
                f.burns.insert(burn);
                self.count_left(&key);
                self.count_burn(burn);
            }
            _ => return Err("This is not an action a chain can read.".into()),
        }
        self.count_gas();
        Ok(())
    }
    /// which app this action is for
    fn which(&self, a: &Action) -> Option<usize> {
        let old = ADDRESSES.with(|l| l.iter().position(|(p, s)| *p == a.program && *s == a.state));
        old.or_else(|| Some(NEW + self.added.iter().position(|n| n.address.to_bytes() == a.program && n.state_address.to_bytes() == a.state)?))
    }
    /// the first block with new signatures, how many blocks wait for a signature, how many keys, and Fork's address
    pub fn quantum(&self) -> Option<Vec<u8>> {
        let since = self.since?;
        Some([&since.to_le_bytes()[..], &self.open.0.to_le_bytes(), &(self.keys.len() as u32).to_le_bytes(), &self.guard.unwrap_or_default()].concat())
    }
    /// the quantum-safe key of an address
    pub fn key(&self, address: &H) -> Option<Vec<u8>> {
        self.keys.get(address).map(|k| k.to_vec())
    }
    fn count_guard(&mut self) {
        let slot = state_address(KEYS).to_bytes();
        let leaf = self.since.map(|n| sha(&[&slot, &n.to_le_bytes(), &self.guard.unwrap_or_default(), &self.wants.unwrap_or_default()]));
        self.state.put(slot, leaf);
    }
    fn count_key(&mut self, address: &H) {
        let slot = sha(&[b"fork new key", address]);
        let leaf = self.keys.get(address).map(|k| sha(&[&slot, &sha(&[k])]));
        self.state.put(slot, leaf);
    }
    /// Is the action really from its signer? Before the switch the old signature says so, after it only the new one
    fn proven(&self, a: &Action, app: usize) -> Result<(), No> {
        let wrong = || Err("The signature is wrong.".into());
        let Some(seal) = a.seal else {
            if self.since.is_some() {
                return Err("This chain needs a quantum-safe signature. Load the page again.".into());
            }
            let signature = Signature::try_from(a.signature).map_err(|_| "The signature is wrong.")?;
            return if signature.verify(&a.signer, a.message) { Ok(()) } else { wrong() };
        };
        let old = a.signature.iter().any(|b| *b != 0);
        match (a.key, app == KEYS) {
            // a new key: it has to belong to the address, and whoever hands it in has to have the secret half
            (Some(key), true) => {
                if !quantum::belongs(&a.signer, a.signature, key) || !quantum::verify(key, seal, &a.signer, a.message) {
                    return wrong();
                }
            }
            (None, false) => {
                if self.since.is_none() {
                    return Err("This chain does not take the new signatures yet. Try again in a minute.".into());
                }
                let key = self.keys.get(&a.signer).ok_or("This person has no quantum-safe key on this chain yet.")?;
                // the 64 bytes of the old signature stay empty, so there is only one way to write an action
                if old || !quantum::verify(key, seal, &a.signer, a.message) {
                    return wrong();
                }
            }
            _ => return Err("This is not an action a chain can read.".into()),
        }
        Ok(())
    }
    /// the two actions of `keys`: a person gets a new key, and Fork switches the chain over
    fn add_key(&mut self, a: &Action) -> Result<(), No> {
        let key = a.key.ok_or("This is not an action a chain can read.")?;
        if self.keys.contains_key(&a.signer) {
            return Err("This person already has a quantum-safe key on this chain.".into());
        }
        if self.keys.len() >= MOST_KEYS {
            return Err("This chain has all the keys it can keep.".into());
        }
        match a.data {
            [10] if self.since.is_some() => {
                // a new chain names the key of Fork's server in its settings. Whoever brings it signs the blocks
                if self.guard.is_none() && self.wants == Some(sha(&[key])) && !self.by_browser {
                    self.guard = Some(a.signer);
                }
            }
            [11] => {
                let admin = match (self.apps_admin, &self.fuel, self.votes) {
                    (Some(k), _, _) => Some(k),
                    (None, Some(f), _) => Some(f.admin),
                    (None, None, true) => self.read(VOTE).and_then(|d| d.get(..32)?.try_into().ok()),
                    (None, None, false) => None,
                };
                if self.since.is_some() {
                    return Err("This chain is already quantum-safe.".into());
                }
                if self.by_browser || admin.is_some_and(|k| k != a.signer) {
                    return Err("Only Fork can switch a chain over.".into());
                }
                if self.done > 0 {
                    return Err("The switch has to be the first action of its block.".into());
                }
                self.guard = Some(a.signer);
                self.since = Some(self.head + 1);
            }
            _ => return Err("This is not an action a chain can read.".into()),
        }
        self.keys.insert(a.signer, key.into());
        self.count_key(&a.signer);
        self.count_guard();
        Ok(())
    }
    /// one row for every new app
    pub fn list(&self) -> Vec<u8> {
        self.added.iter().flat_map(|a| a.row()).collect()
    }
    /// the two actions of `apps`: take in an app, and stop one or let it go on
    fn add_app(&mut self, a: &Action, data: &[u8]) -> Result<(), No> {
        let admin: H = match (self.apps_admin, &self.fuel, self.votes) {
            (Some(k), _, _) => k,
            (None, Some(f), _) => f.admin,
            (None, None, true) => self.read(VOTE).and_then(|d| d.get(..32)?.try_into().ok()).ok_or("Only Fork can add an app.")?,
            (None, None, false) => self.guard.unwrap_or(a.signer),
        };
        // a browser that makes a block cannot take an app in, whoever signed it
        if a.signer != admin || self.by_browser {
            return Err("Only Fork can add or pause an app.".into());
        }
        let i = match (data.first(), data.len()) {
            (Some(8), 74..) => {
                let (print, card): (H, H) = (data[1..33].try_into().expect("32 bytes"), data[33..65].try_into().expect("32 bytes"));
                let size = u32::from_le_bytes(data[65..69].try_into().expect("4 bytes")) as usize;
                let (name, by) = data[72..].split_at_checked(data[71] as usize).ok_or("The name of the app is not right.")?;
                let plain = |t: &[u8], most: usize| (1..=most).contains(&t.len()) && t.iter().all(|c| (32..127).contains(c)) && t[0] != 32 && t[t.len() - 1] != 32;
                if !plain(name, 24) || !plain(by, 30) {
                    return Err("The name of the app is not right.".into());
                }
                if !(1..=MOST_STATE).contains(&size) {
                    return Err("The state of the app has a wrong size.".into());
                }
                if self.added.len() >= MOST_APPS {
                    return Err("This chain is full of apps.".into());
                }
                if self.added.iter().any(|n| n.print == print && n.card == card) {
                    return Err("This chain already has that app.".into());
                }
                let program = apps::program(&print).ok_or(No::File(print))??;
                let app = App { vote: u16::from_le_bytes([data[69], data[70]]), block: self.head + 1, name: name.to_vec(), by: by.to_vec(), ..App::new(program, print, card, size) };
                self.added.push(app);
                self.changed.insert(self.added.len() - 1);
                self.added.len() - 1
            }
            (Some(9), 34) => {
                let i = self.added.iter().position(|n| n.id == data[1..33]).ok_or("This chain does not have that app.")?;
                let on = match data[33] {
                    0 => false,
                    1 => true,
                    _ => return Err("This is not an action a chain can read.".into()),
                };
                if self.added[i].paused == on {
                    return Err(if on { "This app is already paused." } else { "This app is not paused." }.into());
                }
                self.added[i].paused = on;
                i
            }
            _ => return Err("This is not an action a chain can read.".into()),
        };
        self.apps_admin = Some(admin);
        self.count_apps();
        self.count_row(i);
        Ok(())
    }
    /// puts who may add apps and how many there are into the fingerprint again
    fn count_apps(&mut self) {
        let slot = state_address(ADD).to_bytes();
        let leaf = self.apps_admin.map(|k| sha(&[&slot, &k, &(self.added.len() as u32).to_le_bytes()]));
        self.state.put(slot, leaf);
    }
    fn count_row(&mut self, i: usize) {
        let app = &self.added[i];
        let slot = sha(&[b"fork new app", &app.id]);
        self.state.put(slot, Some(sha(&[&slot, &(i as u32).to_le_bytes(), &app.row()])));
    }
    fn count_new(&mut self, i: usize) {
        let app = &self.added[i];
        let (key, a) = (app.state_address.to_bytes(), &app.state);
        self.state.put(key, Some(sha(&[&key, &a.lamports().to_le_bytes(), &a.owner().to_bytes(), &(a.data().len() as u64).to_le_bytes(), a.data()])));
    }
    /// the fingerprint of the full state
    fn root(&mut self) -> H {
        for i in std::mem::take(&mut self.changed) {
            self.count_new(i);
        }
        self.state.root()
    }
    /// the new apps as they were before a block that is wrong
    fn put_apps_back(&mut self, old: Vec<App>, admin: Option<H>) {
        self.changed.clear();
        let new = std::mem::replace(&mut self.added, old);
        self.apps_admin = admin;
        for app in new.iter().skip(self.added.len()) {
            self.state.put(app.state_address.to_bytes(), None);
            self.state.put(sha(&[b"fork new app", &app.id]), None);
        }
        for (i, app) in new.iter().enumerate().take(self.added.len()) {
            self.count_row(i);
            if app.state != self.added[i].state {
                self.count_new(i);
            }
        }
        self.count_apps();
    }
    fn has(&self, app: usize) -> bool {
        if app == VOTE { self.votes } else if app >= FUEL { false } else { self.apps.get(app).copied().unwrap_or(false) }
    }
    pub fn read(&self, app: usize) -> Option<Vec<u8>> {
        if app >= NEW {
            return self.added.get(app - NEW).map(|a| a.state.data().to_vec());
        }
        if !self.has(app) {
            return None;
        }
        self.svm.get_account(&state_address(app)).map(|a| a.data)
    }
    fn set_clock(&mut self, n: u64, time: i64) {
        self.svm.set_sysvar(&Clock { slot: n, epoch_start_timestamp: 0, epoch: 0, leader_schedule_epoch: 0, unix_timestamp: time.div_euclid(1000) });
        if let Some(w) = self.world.as_mut() {
            w.set_clock(n, time);
        }
    }
    /// 21 opens Solana's programs on this chain, 20 is a transaction. Answers how much computing it used
    fn run_solana(&mut self, a: &Action, time: i64, rec: &mut Sha256) -> Result<Option<u64>, No> {
        match (a.data[0], self.world.is_some()) {
            (21, false) => {
                if self.guard != Some(a.signer) || self.by_browser {
                    return Err("Only Fork can add or pause an app.".into());
                }
                let mut w = World::open(a.more)?;
                w.set_clock(self.head + 1, time);
                rec.update(b"open");
                self.world = Some(Box::new(w));
                self.count_world();
                Ok(None)
            }
            (20, true) => {
                let room = MOST_BLOCK_UNITS.saturating_sub(self.units);
                let w = self.world.as_mut().expect("it is there");
                let (units, leaves) = w.run(a.more, a.signer, a.number, room, rec)?;
                self.units += units;
                for (slot, leaf) in leaves {
                    self.state.put(slot, leaf);
                }
                Ok(Some(units))
            }
            (20, false) => Err("This chain does not have Solana's programs.".into()),
            (21, true) => Err("This chain has Solana's programs already.".into()),
            _ => Err("This is not an action a chain can read.".into()),
        }
    }
    fn count_world(&mut self) {
        let slot = state_address(SOLANA).to_bytes();
        let leaf = self.world.as_ref().map(|w| sha(&[&slot, &w.list()]));
        self.state.put(slot, leaf);
    }
    pub fn world(&self) -> Option<&World> {
        self.world.as_deref()
    }
    /// an action in one of the four old apps
    fn run_old(&mut self, app: usize, signer: H, raw: &[u8], rec: &mut Sha256) -> Result<(), No> {
        let tx: Transaction = bincode::deserialize(raw).map_err(|_| "This is not an action a chain can read.")?;
        let purse = Account { lamports: LAMPORTS, owner: Address::default(), data: vec![], executable: false, rent_epoch: u64::MAX };
        self.svm.set_account(Address::new_from_array(signer), purse).map_err(|_| "This key cannot be used.")?;
        if app == VOTE && !self.votes {
            // not in the fingerprint until an action works
            self.empty_votes()?;
        }
        let meta = self.svm.send_transaction(tx).map_err(|e| sentence(&format!("{:?}", e.err)))?;
        rec.update(b"ok");
        rec.update(meta.compute_units_consumed.to_le_bytes());
        rec.update(meta.fee.to_le_bytes());
        for l in &meta.logs {
            rec.update((l.len() as u32).to_le_bytes());
            rec.update(l.as_bytes());
        }
        self.votes |= app == VOTE;
        self.count(app);
        Ok(())
    }
    /// an action in a new app
    fn run_new(&mut self, i: usize, signer: H, data: &[u8], rec: &mut Sha256) -> Result<u64, No> {
        if self.added[i].paused {
            return Err("This app is paused.".into());
        }
        // actions that fail count too, so nobody can keep a block busy for long
        if self.units + MOST_UNITS > MOST_BLOCK_UNITS {
            return Err("The block is full. Try again.".into());
        }
        let done = self.added[i].run(signer, data, &self.svm.accounts_db().sysvar_cache);
        self.units += done.units;
        self.added[i].state = done.result?;
        self.changed.insert(i);
        rec.update(b"new");
        rec.update(done.units.to_le_bytes());
        Ok(done.units)
    }
    /// One action. If it fails, nothing on the chain has changed.
    fn act(&mut self, raw: &[u8], time: i64, rec: &mut Sha256) -> Result<Option<u64>, No> {
        let a = Action::read(raw).ok_or("This is not an action a chain can read.")?;
        let app = self.which(&a).ok_or("This is not an action a chain can read.")?;
        if app < NAMED && !self.apps[app] {
            return Err("This chain does not have that app.".into());
        }
        if a.chain() != &self.id[..24] {
            return Err("This action was signed for another chain.".into());
        }
        // before anything is written: a key that is not proven must not touch an account
        self.proven(&a, app)?;
        let day = time.div_euclid(DAY);
        let used = match self.people.get(&a.signer) {
            Some(p) if a.number <= p.last => return Err("This action was already used, or a newer one came first.".into()),
            Some(p) if p.day == day => p.used,
            _ => 0,
        };
        if matches!(app, FUEL | ADD | KEYS) {
            match app {
                FUEL => self.add_fuel(&a, a.data)?,
                ADD => self.add_app(&a, a.data)?,
                _ => self.add_key(&a)?,
            }
            rec.update(APPS[app].as_bytes());
            // Fork's own work does not use up anything, and a new key does not either
            self.set_person(a.signer, Some(Person { last: a.number, day, used }));
            return Ok(None);
        }
        // Fork carries the coins of everybody from one side to the other, that is no use of its own
        if app == SOLANA && self.guard == Some(a.signer) {
            let units = self.run_solana(&a, time, rec)?;
            self.set_person(a.signer, Some(Person { last: a.number, day, used }));
            return Ok(units);
        }
        // first the free ones, then fuel
        let pay = used >= self.free;
        if pay && !self.fuel.as_ref().is_some_and(|f| f.left.get(&a.signer).is_some_and(|n| *n >= f.price)) {
            return Err(if self.fuel.is_some() { "Your free actions for today are used up, and there is no fuel left." } else { "Your free actions for today are used up." }.into());
        }
        let units = if app == SOLANA { self.run_solana(&a, time, rec)? } else if app >= NEW { Some(self.run_new(app - NEW, a.signer, a.data, rec)?) } else { self.run_old(app, a.signer, a.plain, rec)?; None };
        if pay {
            if let Some(f) = self.fuel.as_mut() {
                let left = f.left.get(&a.signer).copied().unwrap_or(0) - f.price;
                if left == 0 {
                    f.left.remove(&a.signer);
                } else {
                    f.left.insert(a.signer, left);
                }
            }
            self.count_left(&a.signer);
        }
        self.set_person(a.signer, Some(Person { last: a.number, day, used: if pay { used } else { used + 1 } }));
        Ok(units)
    }
    fn close(&mut self, b: &Block) {
        self.head = b.n;
        self.head_hash = b.hash;
        self.head_time = b.time;
        self.open = match b.seal {
            Seal::None if self.since.is_some() => (self.open.0 + 1, b.maker),
            _ => (0, None),
        };
    }
    /// Makes the next block from the actions that work. For each action what happened to it. The place of the signature is empty, whoever makes the block fills it
    pub fn make(&mut self, time: i64, txs: Vec<&[u8]>, maker: Option<H>) -> (Block, Vec<Answer>) {
        let time = time.max(self.head_time);
        let n = self.head + 1;
        self.set_clock(n, time);
        self.units = 0;
        self.by_browser = maker.is_some();
        self.done = 0;
        let (mut rec, mut good, mut why, mut size) = (Sha256::new(), vec![], vec![], 0);
        for t in txs {
            size += t.len();
            let done = if good.len() < MOST_TXS && (self.since.is_none() || size <= MOST_BYTES) { self.act(t, time, &mut rec) } else { Err("The block is full. Try again.".into()) };
            let done = done.map_err(|e| match e {
                No::Say(t) => t,
                No::File(_) => "The program of this app is missing.".into(),
            });
            if done.is_ok() {
                good.push(t.to_vec());
                self.done += 1;
            } else {
                size -= t.len();
            }
            why.push(done);
        }
        let mut b = Block { n, time, parent: self.head_hash, txs: good, receipts: rec.finalize().into(), state: self.root(), hash: [0; 32], maker, seal: Seal::None };
        b.seal = match (self.since, maker) {
            (Some(_), _) => Seal::New(Box::new([0; quantum::SIGNATURE])),
            (None, Some(_)) => Seal::Old([0; 64]),
            (None, None) => Seal::None,
        };
        b.hash = b.make_hash();
        self.close(&b);
        (b, why)
    }
    /// Does all the work of a block again and compares. A wrong block leaves the chain as it was
    pub fn check(&mut self, b: Block) -> Result<(), (Wrong, String)> {
        let no = |w, t: &str| Err((w, t.to_string()));
        if b.n != self.head + 1 {
            return no(Wrong::Order, "This is not the next block.");
        }
        if b.time < self.head_time {
            return no(Wrong::Order, "The block is older than the one before it.");
        }
        if b.parent != self.head_hash {
            return no(Wrong::Parent, "The block does not follow the one before it.");
        }
        if b.make_hash() != b.hash {
            return no(Wrong::Hash, "The hash of the block is wrong.");
        }
        if self.open.0 > 0 && self.open.1 != b.maker {
            return no(Wrong::Maker, "Nobody signed for the blocks before this one.");
        }
        if self.since.is_none() {
            match (&b.maker, &b.seal) {
                (None, Seal::None | Seal::New(_)) => {}
                (Some(key), Seal::Old(signature)) if Signature::from(*signature).verify(key, &self.words(&b)) => {}
                _ => return no(Wrong::Maker, "The signature of the maker is wrong."),
            }
        }
        let signers: BTreeMap<H, Option<Person>> = b.txs.iter().filter_map(|t| Action::read(t)).map(|a| (a.signer, self.people.get(&a.signer).copied())).collect();
        let before: Vec<Option<Vec<u8>>> = if b.txs.is_empty() { vec![] } else { (0..APPS.len()).map(|a| self.read(a)).collect() };
        let votes = self.votes;
        let world = self.world.is_some();
        let fuel = if b.txs.is_empty() { None } else { self.fuel.clone() };
        let (added, admin) = (self.added.clone(), self.apps_admin);
        let (guard, since) = (self.guard, self.since);
        let fresh: Vec<H> = b.txs.iter().filter_map(|t| Action::read(t)).filter(|a| a.key.is_some() && !self.keys.contains_key(&a.signer)).map(|a| a.signer).collect();
        let done = self.again(&b).and_then(|()| self.sealed(&b));
        if done.is_ok() {
            self.close(&b);
        } else {
            for (app, data) in before.into_iter().enumerate() {
                if let Some(d) = data {
                    self.write(app, d).map_err(|e| (Wrong::State, e))?;
                }
            }
            if self.votes && !votes {
                self.votes = false;
                self.empty_votes().map_err(|e| (Wrong::State, e))?;
                self.state.put(state_address(VOTE).to_bytes(), None);
            }
            for (key, p) in signers {
                self.set_person(key, p);
            }
            if !b.txs.is_empty() {
                self.put_back(fuel);
                self.put_apps_back(added, admin);
                if !world {
                    if self.world.take().is_some() {
                        self.count_world();
                    }
                } else if let Some(back) = self.world.as_mut().map(|w| w.undo()) {
                    for (slot, leaf) in back {
                        self.state.put(slot, leaf);
                    }
                }
                for address in fresh {
                    self.keys.remove(&address);
                    self.count_key(&address);
                }
                (self.guard, self.since) = (guard, since);
                self.count_guard();
            }
            self.state.root();
        }
        done
    }
    /// what the maker of a block signs
    fn words(&self, b: &Block) -> Vec<u8> {
        [b"fork: I made this block ", &self.id[..], &b.hash[..]].concat()
    }
    /// The signature of the newest block, when it comes after the block. true = no block waits for one any more
    pub fn finish(&mut self, signature: &[u8]) -> bool {
        if self.open.0 == 0 {
            return true;
        }
        let signer = self.open.1.or(self.guard).unwrap_or_default();
        let words = [b"fork: I made this block ", &self.id[..], &self.head_hash[..]].concat();
        let right = self.keys.get(&signer).is_some_and(|key| quantum::verify(key, signature, &signer, &words));
        if right {
            self.open = (0, None);
        }
        right
    }
    /// From the switch on. The block that brings the key is looked at after its actions, so its own signature can be checked too
    fn sealed(&self, b: &Block) -> Result<(), (Wrong, String)> {
        let no = |t: &str| Err((Wrong::Maker, t.to_string()));
        if self.since.is_none() {
            return if matches!(b.seal, Seal::New(_)) { no("This chain does not take the new signatures yet.") } else { Ok(()) };
        }
        match &b.seal {
            Seal::New(s) => {
                let signer = b.maker.or(self.guard).unwrap_or_default();
                let right = self.keys.get(&signer).is_some_and(|key| quantum::verify(key, &s[..], &signer, &self.words(b)));
                if right { Ok(()) } else { no("The signature of the maker is wrong.") }
            }
            Seal::None if b.txs.is_empty() && self.open.0 < MOST_OPEN => Ok(()),
            Seal::None => no("The signature of the maker is missing."),
            Seal::Old(_) => no("This block needs a quantum-safe signature."),
        }
    }
    fn again(&mut self, b: &Block) -> Result<(), (Wrong, String)> {
        self.set_clock(b.n, b.time);
        self.units = 0;
        self.by_browser = b.maker.is_some();
        self.done = 0;
        let mut rec = Sha256::new();
        for t in &b.txs {
            self.act(t, b.time, &mut rec).map_err(|e| match e {
                No::Say(t) => (Wrong::Action, t),
                No::File(print) => (Wrong::File(print), "The program of an app is missing, or it is not the one the block names.".into()),
            })?;
            self.done += 1;
        }
        if self.since.is_some() && b.txs.iter().map(|t| t.len()).sum::<usize>() > MOST_BYTES {
            return Err((Wrong::Shape, "There is too much in this block.".into()));
        }
        if H::from(rec.finalize()) != b.receipts {
            return Err((Wrong::Receipts, "The actions did something else than the block says.".into()));
        }
        if self.root() != b.state {
            return Err((Wrong::State, "The state after the block is not what the block says.".into()));
        }
        Ok(())
    }
}

/// the numbers come from chain/apps/*.rs
fn sentence(err: &str) -> String {
    let code = err.split("Custom(").nth(1).and_then(|s| s.split(')').next()).and_then(|s| s.parse::<u32>().ok());
    match code {
        Some(10) => "You already hold the crown.",
        Some(20) => "That tile already has that color.",
        Some(21) => "There is no such tile.",
        Some(22) => "There is no such color.",
        Some(30) => "Somebody already has that name.",
        Some(31) => "You already have a name.",
        Some(32) => "A name has 2 to 16 letters a to z, numbers or dashes.",
        Some(33) => "All names on this chain are taken.",
        Some(40) => "There is no open vote.",
        Some(41) => "This vote is over.",
        Some(42) => "There is no such choice.",
        Some(43) => "This vote is full.",
        Some(44) => "Only Fork can open a vote.",
        Some(45) => "You already chose this.",
        _ => "The app refused this action.",
    }
    .into()
}
