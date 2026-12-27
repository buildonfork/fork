//! One chain: its settings, its state, and the rules for a block.
use {
    crate::apps::{self, App, MOST_APPS, MOST_STATE, MOST_UNITS},
    litesvm::LiteSVM,
    sha2::{Digest, Sha256},
    solana_account::{Account, ReadableAccount},
    solana_address::Address,
    solana_clock::Clock,
    solana_signature::Signature,
    solana_transaction::Transaction,
    std::collections::{BTreeMap, BTreeSet},
};

pub type H = [u8; 32];
pub fn sha(parts: &[&[u8]]) -> H {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}
fn hex(h: &H) -> String {
    h.iter().map(|b| format!("{b:02x}")).collect()
}

const APPS: [&str; 6] = ["crown", "wall", "names", "vote", "fuel", "apps"];
const CODE: [&[u8]; 4] = [include_bytes!("../../apps/built/crown.so"), include_bytes!("../../apps/built/wall.so"), include_bytes!("../../apps/built/names.so"), include_bytes!("../../apps/built/vote.so")];
/// the apps that settings can name. The vote app came later: every chain has it, and its state appears with the first vote,
/// so all older blocks keep their fingerprints
const NAMED: usize = 3;
const VOTE: usize = 3;
/// fuel is no program: the engine counts it itself, because it pays for the actions of all apps
const FUEL: usize = 4;
/// `apps` is no program either: it takes in new apps
const ADD: usize = 5;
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
    /// the browser that made this block, and its signature. None: Fork's server made it
    maker: Option<(H, [u8; 64])>,
}
impl Block {
    fn make_hash(&self) -> H {
        let mut t = Sha256::new();
        for x in &self.txs {
            t.update((x.len() as u32).to_le_bytes());
            t.update(x);
        }
        let txs: H = t.finalize().into();
        let maker: &[u8] = self.maker.as_ref().map_or(&[], |m| &m.0);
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
        if let Some((key, signature)) = &self.maker {
            o.extend(key);
            o.extend(signature);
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
        let maker = match b.len() - at {
            0 => None,
            96 => Some((b[at..at + 32].try_into().ok()?, b[at + 32..].try_into().ok()?)),
            _ => return None,
        };
        Some(Self { n, time, parent: hs[0], txs, receipts: hs[1], state: hs[2], hash: hs[3], maker })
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
        Ok(Self { free, colors, apps, parent })
    }
}

/// An action that has the right shape. The layout is fixed, so there is only one way to write each action.
struct Action<'a> {
    signature: &'a [u8],
    message: &'a [u8],
    signer: H,
    program: H,
    state: H,
    number: u64,
}
const DATA_AT: usize = 203;
impl<'a> Action<'a> {
    /// 1 signature | 1 signer, 0 and 1 read only | 3 accounts | chain and number | 1 instruction: program 2, accounts 0 and 1, data
    fn read(b: &'a [u8]) -> Option<Self> {
        if b.len() < DATA_AT || b.len() > DATA_AT + 127 {
            return None;
        }
        let shape = b[0] == 1 && b[65..69] == [1, 0, 1, 3] && b[197..202] == [1, 2, 2, 0, 1] && b[202] as usize == b.len() - DATA_AT;
        if !shape {
            return None;
        }
        Some(Self { signature: &b[1..65], message: &b[65..], signer: b[69..101].try_into().ok()?, program: b[133..165].try_into().ok()?, state: b[101..133].try_into().ok()?, number: u64::from_le_bytes(b[189..197].try_into().ok()?) })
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
    /// loading the apps takes a while, so it happens once and every chain starts from a copy
    static BASE: LiteSVM = {
        let mut svm = LiteSVM::new().with_sigverify(true).with_blockhash_check(false).with_transaction_history(0);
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
        let mut c = Self { id, svm: BASE.with(|b| b.clone()), state: State::new(), people: BTreeMap::new(), free: 0, apps: [false; 3], votes: false, fuel: None, added: vec![], apps_admin: None, changed: BTreeSet::new(), units: 0, by_browser: false, head: 0, head_hash: id, head_time: 0 };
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
            (None, false) => self.apps_admin.unwrap_or(a.signer),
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
            (None, None, false) => a.signer,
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
        let signature = Signature::try_from(a.signature).map_err(|_| "The signature is wrong.")?;
        if !signature.verify(&a.signer, a.message) {
            return Err("The signature is wrong.".into());
        }
        let day = time.div_euclid(DAY);
        let used = match self.people.get(&a.signer) {
            Some(p) if a.number <= p.last => return Err("This action was already used, or a newer one came first.".into()),
            Some(p) if p.day == day => p.used,
            _ => 0,
        };
        if app == FUEL || app == ADD {
            if app == FUEL {
                self.add_fuel(&a, &raw[DATA_AT..])?;
            } else {
                self.add_app(&a, &raw[DATA_AT..])?;
            }
            rec.update(APPS[app].as_bytes());
            // Fork's own work does not use up anything
            self.set_person(a.signer, Some(Person { last: a.number, day, used }));
            return Ok(None);
        }
        // first the free ones, then fuel
        let pay = used >= self.free;
        if pay && !self.fuel.as_ref().is_some_and(|f| f.left.get(&a.signer).is_some_and(|n| *n >= f.price)) {
            return Err(if self.fuel.is_some() { "Your free actions for today are used up, and there is no fuel left." } else { "Your free actions for today are used up." }.into());
        }
        let units = if app >= NEW { Some(self.run_new(app - NEW, a.signer, &raw[DATA_AT..], rec)?) } else { self.run_old(app, a.signer, raw, rec)?; None };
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
    }
    /// Makes the next block from the actions that work. For each action what happened to it
    pub fn make(&mut self, time: i64, txs: Vec<&[u8]>, maker: Option<H>) -> (Block, Vec<Answer>) {
        let time = time.max(self.head_time);
        let n = self.head + 1;
        self.set_clock(n, time);
        self.units = 0;
        self.by_browser = maker.is_some();
        let (mut rec, mut good, mut why) = (Sha256::new(), vec![], vec![]);
        for t in txs {
            let done = if good.len() < MOST_TXS { self.act(t, time, &mut rec) } else { Err("The block is full. Try again.".into()) };
            let done = done.map_err(|e| match e {
                No::Say(t) => t,
                No::File(_) => "The program of this app is missing.".into(),
            });
            if done.is_ok() {
                good.push(t.to_vec());
            }
            why.push(done);
        }
        let mut b = Block { n, time, parent: self.head_hash, txs: good, receipts: rec.finalize().into(), state: self.root(), hash: [0; 32], maker: maker.map(|m| (m, [0; 64])) };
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
        if let Some((key, signature)) = &b.maker {
            let words = [b"fork: I made this block ", &self.id[..], &b.hash[..]].concat();
            if !Signature::from(*signature).verify(key, &words) {
                return no(Wrong::Maker, "The signature of the maker is wrong.");
            }
        }
        let signers: BTreeMap<H, Option<Person>> = b.txs.iter().filter_map(|t| Action::read(t)).map(|a| (a.signer, self.people.get(&a.signer).copied())).collect();
        let before: Vec<Option<Vec<u8>>> = if b.txs.is_empty() { vec![] } else { (0..APPS.len()).map(|a| self.read(a)).collect() };
        let votes = self.votes;
        let fuel = if b.txs.is_empty() { None } else { self.fuel.clone() };
        let (added, admin) = (self.added.clone(), self.apps_admin);
        let done = self.again(&b);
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
            }
            self.state.root();
        }
        done
    }
    fn again(&mut self, b: &Block) -> Result<(), (Wrong, String)> {
        self.set_clock(b.n, b.time);
        self.units = 0;
        self.by_browser = b.maker.is_some();
        let mut rec = Sha256::new();
        for t in &b.txs {
            self.act(t, b.time, &mut rec).map_err(|e| match e {
                No::Say(t) => (Wrong::Action, t),
                No::File(print) => (Wrong::File(print), "The program of an app is missing, or it is not the one the block names.".into()),
            })?;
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
