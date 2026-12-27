//! New apps: programs that come in through a block. Every one of them is treated like an enemy.
//! They never touch the LiteSVM of the four old apps. Each action runs in a world of its own with three accounts
//! (who signed, the state of the app, the program), seven system calls and no other program.
use {
    crate::chain::{sha, H, LAMPORTS},
    litesvm::LiteSVM,
    solana_account::{Account, AccountSharedData, ReadableAccount},
    solana_address::Address,
    solana_instruction_error::InstructionError,
    solana_message::{compiled_instruction::CompiledInstruction, legacy, LegacyMessage, MessageHeader, SanitizedMessage},
    solana_program_runtime::{
        execution_budget::{SVMTransactionExecutionBudget, SVMTransactionExecutionCost},
        invoke_context::{EnvironmentConfig, InvokeContext},
        loaded_programs::{ProgramCacheForTxBatch, ProgramRuntimeEnvironment, ProgramRuntimeEnvironments},
        program_cache_entry::{ProgramCacheEntry, ProgramCacheEntryType},
        program_metrics::LoadProgramMetrics,
        solana_sbpf::{ebpf, program::{BuiltinFunctionDefinition, BuiltinProgram, SBPFVersion}},
        sysvar_cache::SysvarCache,
    },
    solana_sdk_ids::bpf_loader,
    solana_svm_callback::InvokeContextCallback,
    solana_svm_feature_set::SVMFeatureSet,
    solana_transaction_context::transaction::{ExecutionRecord, TransactionContext},
    std::{cell::RefCell, collections::{BTreeMap, HashSet}, sync::Arc},
};

pub const MOST_PROGRAM: usize = 65_536;
pub const MOST_STATE: usize = 131_072;
pub const MOST_APPS: usize = 64;
/// computing for one action
pub const MOST_UNITS: u64 = 100_000;
/// all the system calls a new app can reach. The names of all others are not even known in its world
const CALLS: [&str; 7] = ["sol_get_clock_sysvar", "sol_memcpy_", "sol_memmove_", "sol_memset_", "sol_memcmp_", "sol_sha256", "abort"];
/// programs count as loaded long before this moment. An app never sees this number
const SLOT: u64 = 1_000_000;

pub type Program = Arc<ProgramCacheEntry>;
struct Nobody;
impl InvokeContextCallback for Nobody {}

struct World {
    environments: ProgramRuntimeEnvironments,
    features: SVMFeatureSet,
    budget: SVMTransactionExecutionBudget,
    loader: Program,
}
enum File {
    Bytes(Vec<u8>),
    Program(Program),
}
thread_local! {
    static WORLD: World = World::new();
    /// the programs JavaScript gave us, by fingerprint
    static FILES: RefCell<BTreeMap<H, File>> = const { RefCell::new(BTreeMap::new()) };
}

impl World {
    fn new() -> Self {
        let mut features = LiteSVM::mainnet_feature_set().runtime_features();
        // so that "all computing used up" only means that
        features.deplete_cu_meter_on_vm_failure = false;
        let budget = SVMTransactionExecutionBudget { compute_unit_limit: MOST_UNITS, ..SVMTransactionExecutionBudget::new_with_defaults(false) };
        let all = solana_syscalls::create_program_runtime_environment(&features, &budget, true, false).expect("the system calls are there");
        let mut config = (*all).get_config().clone();
        config.enabled_sbpf_versions = SBPFVersion::V0..=SBPFVersion::V0;
        let mut few = BuiltinProgram::new_loader(config);
        for name in CALLS {
            let (_, call) = (*all).get_function_registry().lookup_by_name(name.as_bytes()).expect("this system call is there");
            few.register_function(name, call).expect("every name is there once");
        }
        let env = ProgramRuntimeEnvironment::from(few);
        Self {
            environments: ProgramRuntimeEnvironments::new(env.clone(), env),
            features,
            budget,
            loader: Arc::new(ProgramCacheEntry::new_builtin(0, solana_bpf_loader_program::Entrypoint::register)),
        }
    }
    /// is this a program that a chain can take in?
    fn load(&self, bytes: &[u8]) -> Result<Program, String> {
        if bytes.len() > MOST_PROGRAM {
            return Err(format!("The program is too big. At most {MOST_PROGRAM} bytes."));
        }
        if !fits(bytes) {
            return Err("This program cannot be taken in: a part of the file is not where the file says.".into());
        }
        let env = self.environments.get_env_for_execution().clone();
        let entry = ProgramCacheEntry::load(&bpf_loader::id(), env, 0, bytes, &mut LoadProgramMetrics::default()).map_err(|e| format!("This program cannot be taken in: {e}"))?;
        let ProgramCacheEntryType::Loaded(program) = &entry.program else {
            return Err("This program cannot be taken in.".into());
        };
        // In sBPF v0 a call is only a number, and the number of a system call works without its name.
        // So look at every instruction, after the loader has changed the numbers: is it a function of the app or one of the seven?
        let (_, text) = program.get_text_bytes();
        for (i, code) in text.chunks_exact(ebpf::INSN_SIZE).enumerate() {
            let number = u32::from_le_bytes([code[4], code[5], code[6], code[7]]);
            let known = || program.get_function_registry().lookup_by_key(number).is_some() || program.get_loader().get_function_registry().lookup_by_key(number).is_some();
            if code[0] == ebpf::CALL_IMM && !known() {
                return Err(format!("This program cannot be taken in: instruction {i} calls something an app may not use."));
            }
        }
        Ok(Arc::new(entry))
    }
}

/// Every part of the file lies inside the file. A browser counts with 32 bits, so the loader would cut bigger numbers short.
/// Numbers are in 64 bits here. That the file has this layout at all is checked by the loader
fn fits(b: &[u8]) -> bool {
    let number = |at: usize, size: usize| -> Option<u64> {
        let mut n = [0u8; 8];
        n[..size].copy_from_slice(b.get(at..at.checked_add(size)?)?);
        Some(u64::from_le_bytes(n))
    };
    let inside = |at: u64, size: u64| at.checked_add(size).is_some_and(|end| end <= b.len() as u64);
    // where the list starts, how long one entry is and how many there are; in an entry: address, place, size in the file
    let list = |start: usize, count: usize, entry: u64, address: u64, place: u64, size: u64| -> Option<bool> {
        let (start, count) = (number(start, 8)?, number(count, 2)?);
        if !inside(start, count * entry) {
            return Some(false);
        }
        for i in 0..count {
            let at = |o: u64| number((start + i * entry + o) as usize, 8);
            if at(address)? > u32::MAX as u64 || !inside(at(place)?, at(size)?) {
                return Some(false);
            }
        }
        Some(true)
    };
    list(32, 56, 56, 16, 8, 32) == Some(true) && list(40, 60, 64, 16, 24, 32) == Some(true)
}

/// a file as it came. Programs for `world` are bigger than the ones of new apps, and are not made ready here
pub fn bytes(print: &H) -> Option<Vec<u8>> {
    FILES.with_borrow(|f| match f.get(print) {
        Some(File::Bytes(b)) => Some(b.clone()),
        _ => None,
    })
}
/// keeps a program in memory. None = too big
pub fn keep(bytes: &[u8]) -> Option<H> {
    if bytes.len() > crate::world::MOST_FILE {
        return None;
    }
    let print = sha(&[bytes]);
    FILES.with_borrow_mut(|f| {
        f.entry(print).or_insert_with(|| File::Bytes(bytes.to_vec()));
    });
    Some(print)
}
pub fn look(bytes: &[u8]) -> Result<(), String> {
    WORLD.with(|w| w.load(bytes)).map(|_| ())
}
/// the program with this fingerprint, ready to run. None = it is not in memory
pub fn program(print: &H) -> Option<Result<Program, String>> {
    FILES.with_borrow_mut(|files| {
        let file = files.get_mut(print)?;
        let bytes = match file {
            File::Program(p) => return Some(Ok(p.clone())),
            File::Bytes(b) => b,
        };
        let made = WORLD.with(|w| w.load(bytes));
        if let Ok(p) = &made {
            *file = File::Program(p.clone());
        }
        Some(made)
    })
}

#[derive(Clone)]
pub struct App {
    pub id: H,
    pub print: H,
    pub card: H,
    pub vote: u16,
    pub paused: bool,
    pub block: u64,
    pub name: Vec<u8>,
    pub by: Vec<u8>,
    pub address: Address,
    pub state_address: Address,
    pub state: AccountSharedData,
    pub program: Program,
}
/// what an app wants to do, and how much computing it used
pub struct Done {
    pub units: u64,
    pub result: Result<AccountSharedData, String>,
}
impl App {
    pub fn new(program: Program, print: H, card: H, size: usize) -> Self {
        let id = sha(&[&print, &card]);
        let address = Address::new_from_array(sha(&[b"fork app ", &id]));
        let state = Account { lamports: LAMPORTS, owner: address, data: vec![0; size], executable: false, rent_epoch: u64::MAX };
        Self { id, print, card, vote: 0, paused: false, block: 0, name: vec![], by: vec![], address, state_address: Address::new_from_array(sha(&[b"fork state ", &id])), state: state.into(), program }
    }
    /// id 32 | program 32 | card 32 | size u32 | vote u16 | paused u8 | block u64 | n u8 | name | b u8 | by
    pub fn row(&self) -> Vec<u8> {
        let size = self.state.data().len() as u32;
        [&self.id[..], &self.print, &self.card, &size.to_le_bytes(), &self.vote.to_le_bytes(), &[self.paused as u8], &self.block.to_le_bytes(), &[self.name.len() as u8], &self.name, &[self.by.len() as u8], &self.by].concat()
    }
    /// One action. Nothing is changed here: the new state is in the answer
    pub fn run(&self, signer: H, data: &[u8], sysvars: &SysvarCache) -> Done {
        WORLD.with(|w| self.run_in(w, signer, data, sysvars))
    }
    fn run_in(&self, w: &World, signer: H, data: &[u8], sysvars: &SysvarCache) -> Done {
        let who = AccountSharedData::from(Account { lamports: LAMPORTS, owner: Address::default(), data: vec![], executable: false, rent_epoch: u64::MAX });
        let code = AccountSharedData::from(Account { lamports: 1, owner: bpf_loader::id(), data: vec![], executable: true, rent_epoch: u64::MAX });
        let keys = vec![Address::new_from_array(signer), self.state_address, self.address];
        let accounts = keys.iter().copied().zip([who.clone(), self.state.clone(), code.clone()]).collect();
        // the signer and the program can only be read, the state can be written
        let message = SanitizedMessage::Legacy(LegacyMessage::new(
            legacy::Message {
                header: MessageHeader { num_required_signatures: 1, num_readonly_signed_accounts: 1, num_readonly_unsigned_accounts: 1 },
                account_keys: keys,
                recent_blockhash: Default::default(),
                instructions: vec![CompiledInstruction { program_id_index: 2, accounts: vec![0, 1], data: data.to_vec() }],
            },
            &HashSet::new(),
        ));
        let mut programs = ProgramCacheForTxBatch::new(SLOT);
        programs.replenish(bpf_loader::id(), w.loader.clone());
        programs.replenish(self.address, self.program.clone());
        // one instruction, and no place for a second one
        let mut context = TransactionContext::new(accounts, Default::default(), 1, 1, 1);
        let mut units = 0;
        let ran = {
            let environment = EnvironmentConfig::new(Default::default(), 0, false, &Nobody, &w.features, &w.environments, sysvars);
            InvokeContext::new(&mut context, &mut programs, environment, None, w.budget, SVMTransactionExecutionCost::default()).process_message(&message, &mut Default::default(), &mut units)
        };
        let result = match ran {
            Err((_, InstructionError::Custom(k))) => Err(format!("The app refused this action. ({k})")),
            Err(_) if units >= MOST_UNITS => Err("The app did not finish in time.".into()),
            Err(_) => Err("The app made a mistake, so nothing has changed.".into()),
            Ok(()) => {
                let after: Vec<AccountSharedData> = ExecutionRecord::from(context).accounts.into_iter().map(|(_, a)| a).collect();
                let same = |a: &AccountSharedData, b: &AccountSharedData| a.owner() == b.owner() && a.lamports() == b.lamports() && a.data().len() == b.data().len() && a.executable() == b.executable();
                match <[AccountSharedData; 3]>::try_from(after) {
                    Ok([w2, state, c2]) if same(&w2, &who) && same(&c2, &code) && same(&state, &self.state) => Ok(state),
                    _ => Err("The app did something an app may not do, so nothing has changed.".into()),
                }
            }
        };
        Done { units, result }
    }
}
