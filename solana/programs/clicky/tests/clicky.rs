//! LiteSVM integration tests. Needs the SBF build first: `cargo build-sbf` (from solana/).

use anchor_lang::prelude::Pubkey;
use anchor_lang::{system_program, AccountDeserialize, InstructionData, ToAccountMetas};
use clicky::state::*;
use clicky::{accounts as acc, instruction as ixd, PlaceBetArgs};
use litesvm::types::{FailedTransactionMetadata, TransactionMetadata};
use litesvm::LiteSVM;
use solana_account::Account;
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const USDC: u64 = 1_000_000;
const T0: i64 = 1_700_000_000;
const TOKEN: Pubkey = anchor_spl::token::ID;

type TxResult = Result<TransactionMetadata, FailedTransactionMetadata>;

fn addr(p: &Pubkey) -> Address {
    Address::new_from_array(p.to_bytes())
}
fn key(k: &Keypair) -> Pubkey {
    Pubkey::new_from_array(k.pubkey().to_bytes())
}
fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &clicky::ID).0
}
fn config_pda() -> Pubkey {
    pda(&[CONFIG_SEED])
}
fn vault_pda() -> Pubkey {
    pda(&[VAULT_SEED])
}
fn player_pda(owner: &Pubkey) -> Pubkey {
    pda(&[PLAYER_SEED, owner.as_ref()])
}
fn bet_pda(owner: &Pubkey, nonce: u64) -> Pubkey {
    pda(&[BET_SEED, owner.as_ref(), &nonce.to_le_bytes()])
}
fn battle_pda(id: u64) -> Pubkey {
    pda(&[BATTLE_SEED, &id.to_le_bytes()])
}
fn entry_pda(battle: &Pubkey, owner: &Pubkey) -> Pubkey {
    pda(&[ENTRY_SEED, battle.as_ref(), owner.as_ref()])
}

fn ix(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    let accounts = accounts
        .to_account_metas(None)
        .into_iter()
        .map(|m| AccountMeta {
            pubkey: Address::new_from_array(m.pubkey.to_bytes()),
            is_signer: m.is_signer,
            is_writable: m.is_writable,
        })
        .collect();
    Instruction { program_id: addr(&clicky::ID), accounts, data: data.data() }
}

#[track_caller]
fn expect_err(res: TxResult, name: &str) {
    match res {
        Ok(_) => panic!("expected {name}, tx succeeded"),
        Err(e) => {
            let logs = e.meta.logs.join("\n");
            assert!(logs.contains(name), "expected {name}, got {:?}\n{logs}", e.err);
        }
    }
}

struct User {
    kp: Keypair,
    token: Pubkey,
}

impl User {
    fn key(&self) -> Pubkey {
        key(&self.kp)
    }
}

struct T {
    svm: LiteSVM,
    admin: Keypair,
    admin_token: Pubkey,
    quote: Keypair,
    resolver: Keypair,
    mint: Pubkey,
}

impl T {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        let so = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/clicky.so");
        svm.add_program_from_file(addr(&clicky::ID), so).expect("run cargo build-sbf first");
        let (admin, quote, resolver) = (Keypair::new(), Keypair::new(), Keypair::new());
        for k in [&admin, &quote, &resolver] {
            svm.airdrop(&k.pubkey(), 100_000_000_000).unwrap();
        }
        let mint = Pubkey::new_unique();
        let mut t = T { svm, admin_token: Pubkey::new_unique(), admin, quote, resolver, mint };
        t.warp(T0);
        t.set_mint();
        t.set_token_account(t.admin_token, key(&t.admin), 1_000_000 * USDC);
        let init = ix(
            acc::Initialize {
                admin: key(&t.admin),
                config: config_pda(),
                usdc_mint: mint,
                vault: vault_pda(),
                token_program: TOKEN,
                system_program: system_program::ID,
            },
            ixd::Initialize {
                quote_signer: key(&t.quote),
                resolver: key(&t.resolver),
                min_stake: 100_000,
                max_payout: 10_000 * USDC,
                min_mult_bps: 11_000,
                max_mult_bps: 990_000,
                settle_timeout: 3600,
            },
        );
        t.send(&[init], &[&t.admin.insecure_clone()]).unwrap();
        t.fund_bankroll(50_000 * USDC).unwrap();
        t.check_invariant();
        t
    }

    fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TxResult {
        self.svm.expire_blockhash();
        let msg = Message::new(ixs, Some(&signers[0].pubkey()));
        let tx = Transaction::new(signers, msg, self.svm.latest_blockhash());
        self.svm.send_transaction(tx)
    }

    fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    fn warp(&mut self, ts: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = ts;
        self.svm.set_sysvar(&c);
    }

    fn set_raw(&mut self, at: Pubkey, data: Vec<u8>) {
        let a = Account { lamports: 10_000_000, data, owner: addr(&TOKEN), executable: false, rent_epoch: 0 };
        self.svm.set_account(addr(&at), a).unwrap();
    }

    fn set_mint(&mut self) {
        let mut d = vec![0u8; 82];
        d[0] = 1; // COption::Some(mint_authority)
        d[4..36].copy_from_slice(key(&self.admin).as_ref());
        d[36..44].copy_from_slice(&u64::MAX.to_le_bytes());
        d[44] = 6;
        d[45] = 1;
        self.set_raw(self.mint, d);
    }

    fn set_token_account(&mut self, at: Pubkey, owner: Pubkey, amount: u64) {
        let mut d = vec![0u8; 165];
        d[0..32].copy_from_slice(self.mint.as_ref());
        d[32..64].copy_from_slice(owner.as_ref());
        d[64..72].copy_from_slice(&amount.to_le_bytes());
        d[108] = 1; // AccountState::Initialized
        self.set_raw(at, d);
    }

    fn token_amount(&self, at: &Pubkey) -> u64 {
        let a = self.svm.get_account(&addr(at)).unwrap();
        u64::from_le_bytes(a.data[64..72].try_into().unwrap())
    }

    fn lamports(&self, at: &Pubkey) -> u64 {
        self.svm.get_account(&addr(at)).map(|a| a.lamports).unwrap_or(0)
    }

    fn get<A: AccountDeserialize>(&self, at: &Pubkey) -> A {
        let a = self.svm.get_account(&addr(at)).expect("account missing");
        A::try_deserialize(&mut a.data.as_slice()).unwrap()
    }

    fn config(&self) -> Config {
        self.get(&config_pda())
    }

    fn balance(&self, u: &User) -> u64 {
        self.get::<Player>(&player_pda(&u.key())).balance
    }

    /// Every token in the vault is accounted for in exactly one bucket.
    #[track_caller]
    fn check_invariant(&self) {
        let c = self.config();
        assert_eq!(self.token_amount(&vault_pda()), c.liabilities().unwrap());
    }

    fn user(&mut self, usdc: u64) -> User {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
        let token = Pubkey::new_unique();
        self.set_token_account(token, key(&kp), usdc);
        User { kp, token }
    }

    fn admin_ix(&mut self, data: impl InstructionData) -> TxResult {
        let i = ix(acc::AdminOnly { admin: key(&self.admin), config: config_pda() }, data);
        let admin = self.admin.insecure_clone();
        self.send(&[i], &[&admin])
    }

    fn fund_bankroll(&mut self, amount: u64) -> TxResult {
        let i = ix(
            acc::FundBankroll {
                admin: key(&self.admin),
                config: config_pda(),
                admin_token: self.admin_token,
                vault: vault_pda(),
                usdc_mint: self.mint,
                token_program: TOKEN,
            },
            ixd::FundBankroll { amount },
        );
        let admin = self.admin.insecure_clone();
        self.send(&[i], &[&admin])
    }

    fn withdraw_bankroll(&mut self, amount: u64) -> TxResult {
        let i = ix(
            acc::WithdrawBankroll {
                admin: key(&self.admin),
                config: config_pda(),
                destination: self.admin_token,
                vault: vault_pda(),
                usdc_mint: self.mint,
                token_program: TOKEN,
            },
            ixd::WithdrawBankroll { amount },
        );
        let admin = self.admin.insecure_clone();
        self.send(&[i], &[&admin])
    }

    fn deposit(&mut self, u: &User, amount: u64) -> TxResult {
        let i = ix(
            acc::Deposit {
                payer: u.key(),
                owner: u.key(),
                config: config_pda(),
                player: player_pda(&u.key()),
                owner_token: u.token,
                vault: vault_pda(),
                usdc_mint: self.mint,
                token_program: TOKEN,
                system_program: system_program::ID,
            },
            ixd::Deposit { amount },
        );
        self.send(&[i], &[&u.kp])
    }

    fn withdraw(&mut self, signer: &Keypair, destination: Pubkey, amount: u64) -> TxResult {
        let i = ix(
            acc::Withdraw {
                owner: key(signer),
                config: config_pda(),
                player: player_pda(&key(signer)),
                destination,
                vault: vault_pda(),
                usdc_mint: self.mint,
                token_program: TOKEN,
            },
            ixd::Withdraw { amount },
        );
        self.send(&[i], &[signer])
    }

    fn set_session(&mut self, u: &User, session: Pubkey, expiry: i64, max_stake: u64) -> TxResult {
        let i = ix(
            acc::SetSession {
                payer: u.key(),
                owner: u.key(),
                config: config_pda(),
                player: player_pda(&u.key()),
                system_program: system_program::ID,
            },
            ixd::SetSession { key: session, expiry, max_stake },
        );
        self.send(&[i], &[&u.kp])
    }

    fn args(&self, nonce: u64, stake: u64, multiplier_bps: u32) -> PlaceBetArgs {
        let now = self.now();
        PlaceBetArgs {
            nonce,
            asset: [7u8; 32],
            window_start: now + 10,
            window_length: 5,
            price_lo: 50_000_000_000, // 0.00000005 at 18 decimals
            price_hi: 60_000_000_000,
            stake,
            multiplier_bps,
            expiry: now + 5,
        }
    }

    fn place_with(&mut self, quote: &Keypair, authority: &Keypair, owner: Pubkey, args: PlaceBetArgs) -> TxResult {
        let i = ix(
            acc::PlaceBet {
                quote_signer: key(quote),
                authority: key(authority),
                owner,
                config: config_pda(),
                player: player_pda(&owner),
                bet: bet_pda(&owner, args.nonce),
                system_program: system_program::ID,
            },
            ixd::PlaceBet { args },
        );
        self.send(&[i], &[quote, authority])
    }

    fn place(&mut self, authority: &Keypair, owner: Pubkey, args: PlaceBetArgs) -> TxResult {
        let quote = self.quote.insecure_clone();
        self.place_with(&quote, authority, owner, args)
    }

    fn settle_with(&mut self, resolver: &Keypair, owner: Pubkey, nonce: u64, won: bool) -> TxResult {
        let i = ix(
            acc::SettleBet {
                resolver: key(resolver),
                bet: bet_pda(&owner, nonce),
                rent_payer: key(&self.quote),
                player: player_pda(&owner),
                config: config_pda(),
            },
            ixd::SettleBet { won },
        );
        self.send(&[i], &[resolver])
    }

    fn settle(&mut self, owner: Pubkey, nonce: u64, won: bool) -> TxResult {
        let resolver = self.resolver.insecure_clone();
        self.settle_with(&resolver, owner, nonce, won)
    }

    fn reclaim(&mut self, u: &User, nonce: u64) -> TxResult {
        let i = ix(
            acc::ReclaimStake {
                owner: u.key(),
                bet: bet_pda(&u.key(), nonce),
                rent_payer: key(&self.quote),
                player: player_pda(&u.key()),
                config: config_pda(),
            },
            ixd::ReclaimStake {},
        );
        self.send(&[i], &[&u.kp])
    }

    fn create_battle(&mut self, fee: u64, start: i64, end: i64, max_players: u16, rake_bps: u16) -> (TxResult, Pubkey) {
        let admin = self.admin.insecure_clone();
        self.create_battle_as(&admin, fee, start, end, max_players, rake_bps)
    }

    fn create_battle_as(
        &mut self,
        signer: &Keypair,
        fee: u64,
        start: i64,
        end: i64,
        max_players: u16,
        rake_bps: u16,
    ) -> (TxResult, Pubkey) {
        let battle = battle_pda(self.config().next_battle_id);
        let i = ix(
            acc::CreateBattle {
                admin: key(signer),
                config: config_pda(),
                battle,
                system_program: system_program::ID,
            },
            ixd::CreateBattle { entry_fee: fee, start_time: start, end_time: end, max_players, rake_bps },
        );
        (self.send(&[i], &[signer]), battle)
    }

    fn join(&mut self, u: &User, battle: Pubkey) -> TxResult {
        let i = ix(
            acc::JoinBattle {
                payer: u.key(),
                owner: u.key(),
                config: config_pda(),
                battle,
                player: player_pda(&u.key()),
                entry: entry_pda(&battle, &u.key()),
                system_program: system_program::ID,
            },
            ixd::JoinBattle {},
        );
        self.send(&[i], &[&u.kp])
    }

    fn settle_battle(&mut self, battle: Pubkey, winner: &User) -> TxResult {
        let i = ix(
            acc::SettleBattle {
                resolver: key(&self.resolver),
                config: config_pda(),
                battle,
                winner_player: player_pda(&winner.key()),
                winner_entry: entry_pda(&battle, &winner.key()),
            },
            ixd::SettleBattle {},
        );
        let resolver = self.resolver.insecure_clone();
        self.send(&[i], &[&resolver])
    }

    fn cancel_battle(&mut self, signer: &Keypair, battle: Pubkey) -> TxResult {
        let i = ix(acc::CancelBattle { admin: key(signer), config: config_pda(), battle }, ixd::CancelBattle {});
        self.send(&[i], &[signer])
    }

    fn refund(&mut self, u: &User, battle: Pubkey) -> TxResult {
        let i = ix(
            acc::RefundBattleEntry {
                owner: u.key(),
                config: config_pda(),
                battle,
                player: player_pda(&u.key()),
                entry: entry_pda(&battle, &u.key()),
            },
            ixd::RefundBattleEntry {},
        );
        self.send(&[i], &[&u.kp])
    }
}

// ------------------------------------------------------------------ funds

#[test]
fn deposit_and_withdraw() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 100 * USDC).unwrap();
    assert_eq!(t.balance(&u), 100 * USDC);
    assert_eq!(t.token_amount(&u.token), 900 * USDC);
    assert_eq!(t.config().total_player_balance, 100 * USDC);
    t.check_invariant();

    // Withdraw to any account of the mint.
    let dest = Pubkey::new_unique();
    t.set_token_account(dest, Pubkey::new_unique(), 0);
    t.withdraw(&u.kp.insecure_clone(), dest, 40 * USDC).unwrap();
    assert_eq!(t.balance(&u), 60 * USDC);
    assert_eq!(t.token_amount(&dest), 40 * USDC);
    t.check_invariant();

    expect_err(t.withdraw(&u.kp.insecure_clone(), dest, 61 * USDC), "InsufficientBalance");
    expect_err(t.deposit(&u, 0), "ZeroAmount");

    // Paused: deposits stop, withdrawals still work.
    t.admin_ix(ixd::SetPaused { paused: true }).unwrap();
    expect_err(t.deposit(&u, USDC), "Paused");
    t.withdraw(&u.kp.insecure_clone(), u.token, 60 * USDC).unwrap();
    assert_eq!(t.balance(&u), 0);
    t.check_invariant();
}

#[test]
fn bankroll_admin_only_and_free_only() {
    let mut t = T::new();
    expect_err(t.withdraw_bankroll(50_000 * USDC + 1), "InsufficientBankroll");
    let u = t.user(10 * USDC);
    let i = ix(
        acc::AdminOnly { admin: u.key(), config: config_pda() },
        ixd::SetPaused { paused: true },
    );
    expect_err(t.send(&[i], &[&u.kp]), "NotAuthorized");
    t.withdraw_bankroll(10_000 * USDC).unwrap();
    assert_eq!(t.config().bankroll, 40_000 * USDC);
    t.check_invariant();
}

#[test]
fn limits_validated() {
    let mut t = T::new();
    let bad = |settle_timeout, min_mult_bps| ixd::SetLimits {
        min_stake: 100_000,
        max_payout: 10_000 * USDC,
        min_mult_bps,
        max_mult_bps: 990_000,
        settle_timeout,
    };
    expect_err(t.admin_ix(bad(3599, 11_000)), "InvalidLimits");
    expect_err(t.admin_ix(bad(604_801, 11_000)), "InvalidLimits");
    expect_err(t.admin_ix(bad(3600, 9_999)), "InvalidLimits");
    t.admin_ix(bad(7200, 10_000)).unwrap();
    assert_eq!(t.config().settle_timeout, 7200);
}

// ------------------------------------------------------------------ betting

#[test]
fn bet_by_owner_settled_won() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 100 * USDC).unwrap();
    let args = t.args(1, 10 * USDC, 25_000);
    t.place(&u.kp.insecure_clone(), u.key(), args).unwrap();

    let bet: Bet = t.get(&bet_pda(&u.key(), 1));
    assert_eq!((bet.stake, bet.payout, bet.status), (10 * USDC, 25 * USDC, BET_OPEN));
    assert_eq!(bet.window_end, args.window_start + 5);
    assert_eq!(bet.rent_payer, key(&t.quote));
    assert_eq!(bet.price_lo, 50_000_000_000);
    let c = t.config();
    assert_eq!(c.total_open_payout, 25 * USDC);
    assert_eq!(c.bankroll, 50_000 * USDC - 15 * USDC);
    assert_eq!(t.balance(&u), 90 * USDC);
    t.check_invariant();

    // Same nonce cannot be reused while the bet exists.
    let mut again = t.args(1, 10 * USDC, 25_000);
    again.asset = [9u8; 32];
    assert!(t.place(&u.kp.insecure_clone(), u.key(), again).is_err());

    expect_err(t.settle(u.key(), 1, true), "WindowNotEnded");
    t.warp(bet.window_end);
    let impostor = Keypair::new();
    t.svm.airdrop(&impostor.pubkey(), 1_000_000_000).unwrap();
    expect_err(t.settle_with(&impostor, u.key(), 1, true), "NotAuthorized");

    let quote_before = t.lamports(&key(&t.quote));
    let rent = t.lamports(&bet_pda(&u.key(), 1));
    let res = t.settle(u.key(), 1, true).unwrap();
    assert!(res.logs.iter().any(|l| l.starts_with("Program data: ")), "BetSettled event emitted");
    assert_eq!(t.balance(&u), 115 * USDC);
    assert_eq!(t.config().total_open_payout, 0);
    assert_eq!(t.lamports(&bet_pda(&u.key(), 1)), 0, "bet closed");
    assert_eq!(t.lamports(&key(&t.quote)), quote_before + rent, "rent back to quote signer");
    t.check_invariant();
}

#[test]
fn bet_by_session_key_settled_lost() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 100 * USDC).unwrap();
    let session = Keypair::new();
    let now = t.now();
    t.set_session(&u, key(&session), now + 600, 5 * USDC).unwrap();

    // Payout rounds down: 1.234567 * 1.1 = 1.3580237 -> 1.358023.
    let args = t.args(42, 1_234_567, 11_000);
    t.place(&session, u.key(), args).unwrap();
    assert_eq!(t.get::<Bet>(&bet_pda(&u.key(), 42)).payout, 1_358_023);
    t.check_invariant();

    t.warp(args.window_start + 5);
    t.settle(u.key(), 42, false).unwrap();
    assert_eq!(t.balance(&u), 100 * USDC - 1_234_567);
    assert_eq!(t.config().bankroll, 50_000 * USDC + 1_234_567);
    t.check_invariant();
}

#[test]
fn session_rules() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 100 * USDC).unwrap();
    let session = Keypair::new();
    let now = t.now();

    expect_err(t.set_session(&u, u.key(), now + 600, USDC), "InvalidSession");
    expect_err(t.set_session(&u, key(&session), now, USDC), "InvalidSession");
    expect_err(t.set_session(&u, key(&session), now + 600, 99_999), "InvalidSession");
    t.set_session(&u, key(&session), now + 600, 5 * USDC).unwrap();

    let over = t.args(1, 5 * USDC + 1, 20_000);
    expect_err(t.place(&session, u.key(), over), "SessionStakeExceeded");

    // Session keys can never withdraw: there is no player account for them to sign as.
    assert!(t.withdraw(&session, u.token, USDC).is_err());

    t.warp(now + 601);
    let args = t.args(2, USDC, 20_000);
    expect_err(t.place(&session, u.key(), args), "SessionExpired");

    let stranger = Keypair::new();
    let args = t.args(3, USDC, 20_000);
    expect_err(t.place(&stranger, u.key(), args), "NotAuthorized");

    // Revoke kills a live session.
    let now = t.now();
    t.set_session(&u, key(&session), now + 600, 5 * USDC).unwrap();
    let i = ix(acc::RevokeSession { owner: u.key(), player: player_pda(&u.key()) }, ixd::RevokeSession {});
    t.send(&[i], &[&u.kp]).unwrap();
    let args = t.args(4, USDC, 20_000);
    expect_err(t.place(&session, u.key(), args), "NotAuthorized");
}

#[test]
fn place_bet_rejections() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 500 * USDC).unwrap();
    let owner = u.kp.insecure_clone();

    let fake_quote = Keypair::new();
    t.svm.airdrop(&fake_quote.pubkey(), 1_000_000_000).unwrap();
    let args = t.args(1, USDC, 20_000);
    expect_err(t.place_with(&fake_quote, &owner, u.key(), args), "NotAuthorized");

    let mut a = t.args(2, USDC, 20_000);
    a.window_start = t.now();
    expect_err(t.place(&owner, u.key(), a), "WindowAlreadyStarted");

    let mut a = t.args(3, USDC, 20_000);
    a.expiry = t.now() - 1;
    expect_err(t.place(&owner, u.key(), a), "QuoteExpired");

    let mut a = t.args(4, USDC, 20_000);
    a.window_length = 0;
    expect_err(t.place(&owner, u.key(), a), "InvalidWindow");

    let mut a = t.args(5, USDC, 20_000);
    a.price_lo = a.price_hi + 1;
    expect_err(t.place(&owner, u.key(), a), "InvalidBand");

    expect_err(t.place(&owner, u.key(), t.args(6, 99_999, 20_000)), "StakeOutOfRange");
    expect_err(t.place(&owner, u.key(), t.args(7, USDC, 10_999)), "MultiplierOutOfRange");
    expect_err(t.place(&owner, u.key(), t.args(8, USDC, 990_001)), "MultiplierOutOfRange");
    expect_err(t.place(&owner, u.key(), t.args(9, 501 * USDC, 11_000)), "InsufficientBalance");
    expect_err(t.place(&owner, u.key(), t.args(10, 200 * USDC, 990_000)), "PayoutTooLarge");

    // Shrink the bankroll to 0.5 USDC: a 1 USDC bet at 2x needs a 1 USDC reservation.
    t.withdraw_bankroll(50_000 * USDC - 500_000).unwrap();
    expect_err(t.place(&owner, u.key(), t.args(11, USDC, 20_000)), "InsufficientBankroll");

    t.admin_ix(ixd::SetPaused { paused: true }).unwrap();
    expect_err(t.place(&owner, u.key(), t.args(12, USDC, 11_000)), "Paused");
    t.check_invariant();
}

#[test]
fn reclaim_after_timeout() {
    let mut t = T::new();
    let u = t.user(1_000 * USDC);
    t.deposit(&u, 100 * USDC).unwrap();
    let args = t.args(1, 10 * USDC, 30_000);
    t.place(&u.kp.insecure_clone(), u.key(), args).unwrap();
    let end = args.window_start + 5;

    t.warp(end + 3599);
    expect_err(t.reclaim(&u, 1), "SettleTimeoutNotReached");
    t.warp(end + 3600);
    expect_err(t.settle(u.key(), 1, true), "SettlementExpired");

    let other = t.user(0);
    let i = ix(
        acc::ReclaimStake {
            owner: other.key(),
            bet: bet_pda(&u.key(), 1),
            rent_payer: key(&t.quote),
            player: player_pda(&u.key()),
            config: config_pda(),
        },
        ixd::ReclaimStake {},
    );
    assert!(t.send(&[i], &[&other.kp]).is_err(), "only the owner reclaims");

    t.reclaim(&u, 1).unwrap();
    assert_eq!(t.balance(&u), 100 * USDC);
    let c = t.config();
    assert_eq!((c.bankroll, c.total_open_payout), (50_000 * USDC, 0));
    assert_eq!(t.lamports(&bet_pda(&u.key(), 1)), 0);
    t.check_invariant();
}

// ------------------------------------------------------------------ battles

#[test]
fn battle_join_and_settle() {
    let mut t = T::new();
    let (a, b) = (t.user(100 * USDC), t.user(100 * USDC));
    t.deposit(&a, 50 * USDC).unwrap();
    t.deposit(&b, 50 * USDC).unwrap();
    let now = t.now();

    expect_err(t.create_battle(10 * USDC, now, now + 400, 4, 500).0, "InvalidBattleParams");
    expect_err(t.create_battle(10 * USDC, now + 100, now + 400, 65, 500).0, "InvalidBattleParams");
    expect_err(t.create_battle(10 * USDC, now + 100, now + 400, 4, 1001).0, "InvalidBattleParams");
    let (res, battle) = t.create_battle(10 * USDC, now + 100, now + 400, 2, 500);
    res.unwrap();
    assert_eq!(battle, battle_pda(1));
    assert_eq!(t.config().next_battle_id, 2);

    t.join(&a, battle).unwrap();
    assert!(t.join(&a, battle).is_err(), "double join");
    t.join(&b, battle).unwrap();
    let c = t.user(100 * USDC);
    t.deposit(&c, 50 * USDC).unwrap();
    expect_err(t.join(&c, battle), "BattleFull");
    assert_eq!(t.balance(&a), 40 * USDC);
    assert_eq!(t.config().total_battle_pot, 20 * USDC);
    t.check_invariant();

    expect_err(t.settle_battle(battle, &a), "BattleNotEnded");
    expect_err(t.settle_battle(battle, &c), "AccountNotInitialized");
    t.warp(now + 400);
    t.settle_battle(battle, &a).unwrap();
    assert_eq!(t.balance(&a), 40 * USDC + 19 * USDC);
    let cfg = t.config();
    assert_eq!((cfg.total_battle_pot, cfg.bankroll), (0, 50_001 * USDC));
    let bt: Battle = t.get(&battle);
    assert_eq!((bt.status, bt.winner), (BATTLE_SETTLED, a.key()));
    expect_err(t.refund(&b, battle), "NotRefundable");
    t.check_invariant();
}

#[test]
fn battle_refunds() {
    let mut t = T::new();
    let (a, b) = (t.user(100 * USDC), t.user(100 * USDC));
    t.deposit(&a, 50 * USDC).unwrap();
    t.deposit(&b, 50 * USDC).unwrap();
    let now = t.now();

    // Lone entrant: refundable once the battle starts.
    let (res, lone) = t.create_battle(5 * USDC, now + 100, now + 400, 4, 0);
    res.unwrap();
    t.join(&a, lone).unwrap();
    expect_err(t.refund(&a, lone), "NotRefundable");
    t.warp(now + 100);
    expect_err(t.join(&b, lone), "BattleStarted");
    t.warp(now + 400);
    expect_err(t.settle_battle(lone, &a), "NotEnoughPlayers");
    t.refund(&a, lone).unwrap();
    assert_eq!(t.balance(&a), 50 * USDC);
    assert_eq!(t.get::<Battle>(&lone).status, BATTLE_CANCELLED);
    assert_eq!(t.lamports(&entry_pda(&lone, &a.key())), 0, "entry closed");
    t.check_invariant();

    // Admin cancel, then both refund.
    let now = t.now();
    let (res, battle) = t.create_battle(5 * USDC, now + 100, now + 400, 4, 0);
    res.unwrap();
    t.join(&a, battle).unwrap();
    t.join(&b, battle).unwrap();
    expect_err(t.cancel_battle(&a.kp.insecure_clone(), battle), "NotAuthorized");
    let admin = t.admin.insecure_clone();
    t.cancel_battle(&admin, battle).unwrap();
    t.refund(&a, battle).unwrap();
    t.refund(&b, battle).unwrap();
    assert!(t.refund(&b, battle).is_err(), "refund twice");
    assert_eq!((t.balance(&a), t.balance(&b)), (50 * USDC, 50 * USDC));
    assert_eq!(t.config().total_battle_pot, 0);
    t.check_invariant();

    // Resolver missed the 24h deadline: auto-cancel on first refund.
    let now = t.now();
    let (res, stale) = t.create_battle(5 * USDC, now + 100, now + 400, 4, 0);
    res.unwrap();
    t.join(&a, stale).unwrap();
    t.join(&b, stale).unwrap();
    t.warp(now + 400 + 86_400);
    expect_err(t.settle_battle(stale, &a), "SettlementExpired");
    t.refund(&b, stale).unwrap();
    assert_eq!(t.balance(&b), 50 * USDC);
    t.check_invariant();
}

#[test]
fn battle_operator_roles() {
    let mut t = T::new();
    let now = t.now();
    let stranger = Keypair::new();
    t.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    expect_err(t.create_battle_as(&stranger, USDC, now + 100, now + 400, 2, 500).0, "NotAuthorized");
    let resolver = t.resolver.insecure_clone();
    let (res, battle) = t.create_battle_as(&resolver, USDC, now + 100, now + 400, 2, 500);
    res.unwrap();
    assert_eq!(battle, battle_pda(1));
}
