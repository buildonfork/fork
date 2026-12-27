//! Normal Solana transactions on a Fork chain: token programs, Hyperlane, everything that Fork takes in here.
//! They live in a LiteSVM of their own and never see the apps. The message is exactly Solana's. What is different: who signs
//! is proven by the quantum-safe signature of the action around it, so the 64 bytes of every old signature stay empty.
use {
    crate::{apps, chain::{sha, H}},
    litesvm::LiteSVM,
    sha2::{Digest, Sha256},
    solana_account::{Account, AccountSharedData, ReadableAccount},
    solana_address::Address,
    solana_clock::Clock,
    solana_message::VersionedMessage,
    solana_transaction::versioned::VersionedTransaction,
    std::{collections::{BTreeMap, BTreeSet}, str::FromStr},
};

/// a program of this kind
pub const MOST_FILE: usize = 400_000;
/// the size of a transaction, the same as on Solana
pub const MOST_TX: usize = 1232;
/// computing for one transaction
pub const MOST_UNITS: u64 = 600_000;
/// bytes of all accounts together
const MOST_BYTES: u64 = 24 << 20;
/// What everybody starts a transaction with. It is worth nothing: Solana's engine asks for a fee and for rent
const PURSE: u64 = 20_000_000;
/// the programs that every chain with this app has from the start: system, compute budget, both token programs, token accounts, memo
const BASIC: [&str; 6] = ["11111111111111111111111111111111", "ComputeBudget111111111111111111111111111111", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"];

thread_local! {
    static START: (LiteSVM, BTreeSet<Address>) = (
        LiteSVM::new().with_sigverify(false).with_blockhash_check(false).with_transaction_history(0),
        BASIC.iter().map(|a| Address::from_str(a).expect("an address")).collect(),
    );
}

pub enum Fail {
    Say(String),
    File(H),
}
fn say<T>(t: &str) -> Result<T, Fail> {
    Err(Fail::Say(t.into()))
}

#[derive(Clone)]
pub struct World {
    svm: LiteSVM,
    /// what may be called
    may: BTreeSet<Address>,
    /// the programs that Fork took in, and their fingerprints
    pub programs: Vec<(H, H)>,
    /// every account that counts, and how big it is. The purse of a signer is not one
    sizes: BTreeMap<H, u32>,
    bytes: u64,
    /// the accounts as they were before this block, the newest change last
    before: Vec<(Address, Option<AccountSharedData>)>,
}
/// the address of the i-th extra signer of a transaction: a new account, or the number of a message. Only this person can use it, and only once
pub fn once(signer: &H, number: u64, i: u8) -> Address {
    Address::new_from_array(sha(&[b"fork one-time key", signer, &number.to_le_bytes(), &[i]]))
}

impl World {
    /// list: address 32, fingerprint 32, again and again
    pub fn open(list: &[u8]) -> Result<Self, Fail> {
        if list.is_empty() || list.len() % 64 != 0 {
            return say("The list of programs cannot be read.");
        }
        let (svm, may) = START.with(|(s, m)| (s.clone(), m.clone()));
        let mut w = Self { svm, may, programs: vec![], sizes: BTreeMap::new(), bytes: 0, before: vec![] };
        for row in list.chunks_exact(64) {
            let (address, print): (H, H) = (row[..32].try_into().expect("32 bytes"), row[32..].try_into().expect("32 bytes"));
            let at = Address::new_from_array(address);
            if w.svm.get_account(&at).is_some() || w.may.contains(&at) {
                return say("There is a program at this address already.");
            }
            let bytes = apps::bytes(&print).ok_or(Fail::File(print))?;
            if w.svm.add_program(at, &bytes).is_err() {
                return say("This program cannot be taken in.");
            }
            w.may.insert(at);
            w.programs.push((address, print));
        }
        Ok(w)
    }
    pub fn set_clock(&mut self, n: u64, time: i64) {
        self.svm.set_sysvar(&Clock { slot: n, epoch_start_timestamp: 0, epoch: 0, leader_schedule_epoch: 0, unix_timestamp: time.div_euclid(1000) });
        self.before.clear();
    }
    /// how much computing this transaction asks for, or why it cannot be taken
    fn fits(&self, tx: &VersionedTransaction, raw: &[u8], signer: &H, number: u64) -> Result<u64, Fail> {
        // there is only one way to write a transaction
        if bincode::serialize(tx).ok().as_deref() != Some(raw) {
            return say("This is not a transaction of Solana.");
        }
        let m = &tx.message;
        match m {
            VersionedMessage::Legacy(_) => {}
            VersionedMessage::V0(v) if v.address_table_lookups.is_empty() => {}
            _ => return say("Transactions with an address table do not work here."),
        }
        let (keys, signers) = (m.static_account_keys(), m.header().num_required_signatures as usize);
        if signers == 0 || keys.len() < signers || tx.signatures.len() != signers || keys[0].to_bytes() != *signer {
            return say("This transaction has to be signed and paid by the person who sends it.");
        }
        if keys.iter().enumerate().take(signers).skip(1).any(|(i, k)| *k != once(signer, number, i as u8)) {
            return say("This transaction needs somebody else's signature too.");
        }
        if tx.signatures.iter().any(|s| s.as_ref().iter().any(|b| *b != 0)) {
            return say("An old signature does not count here. Its place has to stay empty.");
        }
        let budget = Address::from_str(BASIC[1]).expect("an address");
        let (mut asked, mut parts) = (None, 0u64);
        for i in m.instructions() {
            let Some(p) = keys.get(i.program_id_index as usize) else { return say("This is not a transaction of Solana.") };
            if !self.may.contains(p) {
                return say("This chain does not have a program that this transaction calls.");
            }
            if *p != budget {
                parts += 1;
            } else if let [2, a, b, c, d] = i.data[..] {
                asked = Some(u32::from_le_bytes([a, b, c, d]) as u64);
            }
        }
        // a program that is not on the list cannot be called through another one either
        if keys.iter().any(|k| !self.may.contains(k) && self.svm.accounts_db().get_account(k).is_some_and(|a| a.executable())) {
            return say("This chain does not have a program that this transaction calls.");
        }
        let units = asked.unwrap_or(parts * 200_000);
        if units > MOST_UNITS {
            return say("This transaction asks for too much computing.");
        }
        Ok(units)
    }
    /// One transaction of Solana. If it fails, nothing has changed. Answers how much computing it used
    pub fn run(&mut self, raw: &[u8], signer: H, number: u64, room: u64, rec: &mut Sha256) -> Result<(u64, Vec<(H, Option<H>)>), Fail> {
        let Ok(tx) = bincode::deserialize::<VersionedTransaction>(raw) else { return say("This is not a transaction of Solana.") };
        if self.fits(&tx, raw, &signer, number)? > room {
            return say("The block is full. Try again.");
        }
        if self.bytes > MOST_BYTES {
            return say("This chain is full.");
        }
        let who = Address::new_from_array(signer);
        let keys: Vec<Address> = tx.message.static_account_keys().to_vec();
        let old: Vec<(Address, Option<AccountSharedData>)> = keys.iter().map(|k| (*k, self.svm.accounts_db().get_account(k))).collect();
        let purse = Account { lamports: PURSE, owner: Address::default(), data: vec![], executable: false, rent_epoch: u64::MAX };
        if self.svm.set_account(who, purse).is_err() {
            return say("This key cannot be used.");
        }
        let done = self.svm.send_transaction(tx);
        let meta = match done {
            Ok(m) => m,
            Err(e) => {
                self.put(who, old[0].1.clone());
                let t = format!("{:?}", e.err);
                let part = t.split("InstructionError(").nth(1).and_then(|s| s.split(',').next()).and_then(|s| s.parse::<u32>().ok());
                let code = t.split("Custom(").nth(1).and_then(|s| s.split(')').next()).and_then(|s| s.parse::<u32>().ok());
                return Err(Fail::Say(match (part, code) {
                    (Some(i), Some(c)) => format!("A Solana program refused this: instruction {}, code {c}.", i + 1),
                    (Some(i), None) => format!("A Solana program refused this: instruction {}.", i + 1),
                    _ => "Solana's engine refused this transaction.".into(),
                }));
            }
        };
        rec.update(b"solana");
        rec.update(meta.compute_units_consumed.to_le_bytes());
        for l in &meta.logs {
            rec.update((l.len() as u32).to_le_bytes());
            rec.update(l.as_bytes());
        }
        // what is left in the purse is gone, and nobody keeps anything in the account of a key
        self.put(who, None);
        let mut leaves = vec![];
        for (k, was) in old {
            let now = self.svm.accounts_db().get_account(&k);
            if self.may.contains(&k) || now == was {
                continue;
            }
            leaves.push(self.count(&k));
            self.before.push((k, was));
        }
        Ok((meta.compute_units_consumed, leaves))
    }
    fn put(&mut self, k: Address, a: Option<AccountSharedData>) {
        // an account with no lamports is no account
        let _ = self.svm.set_account(k, a.map(Account::from).unwrap_or_default());
    }
    /// the line of an account in the fingerprint of the chain
    fn count(&mut self, k: &Address) -> (H, Option<H>) {
        let key = k.to_bytes();
        let slot = sha(&[b"fork solana account", &key]);
        let now = self.svm.accounts_db().get_account(k).filter(|a| a.lamports() > 0);
        self.bytes -= self.sizes.remove(&key).map_or(0, |n| n as u64 + 128);
        let leaf = now.map(|a| {
            self.sizes.insert(key, a.data().len() as u32);
            self.bytes += a.data().len() as u64 + 128;
            sha(&[&slot, &a.lamports().to_le_bytes(), &a.owner().to_bytes(), &[a.executable() as u8], &(a.data().len() as u64).to_le_bytes(), a.data()])
        });
        (slot, leaf)
    }
    /// everything as it was before this block
    pub fn undo(&mut self) -> Vec<(H, Option<H>)> {
        let list = std::mem::take(&mut self.before);
        list.into_iter().rev().map(|(k, a)| { self.put(k, a); self.count(&k) }).collect()
    }
    /// lamports u64, executable u8, owner 32, data
    pub fn account(&self, key: &H) -> Option<Vec<u8>> {
        let a = self.svm.accounts_db().get_account(&Address::new_from_array(*key)).filter(|a| a.lamports() > 0)?;
        Some([&a.lamports().to_le_bytes()[..], &[a.executable() as u8], &a.owner().to_bytes(), a.data()].concat())
    }
    /// the accounts of a program: address 32 again and again
    pub fn owned(&self, program: &H) -> Vec<u8> {
        self.sizes.keys().filter(|k| self.svm.accounts_db().get_account(&Address::new_from_array(**k)).is_some_and(|a| a.owner().to_bytes() == *program)).flatten().copied().collect()
    }
    /// how many accounts u32, their bytes u64, then the programs that Fork took in: address 32, fingerprint 32
    pub fn about(&self) -> Vec<u8> {
        [&(self.sizes.len() as u32).to_le_bytes()[..], &self.bytes.to_le_bytes(), &self.list()].concat()
    }
    pub fn list(&self) -> Vec<u8> {
        self.programs.iter().flat_map(|(a, p)| [*a, *p].concat()).collect()
    }
}
