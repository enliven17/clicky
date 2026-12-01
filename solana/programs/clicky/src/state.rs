use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"config";
pub const VAULT_SEED: &[u8] = b"vault";
pub const PLAYER_SEED: &[u8] = b"player";
pub const BET_SEED: &[u8] = b"bet";
pub const BATTLE_SEED: &[u8] = b"battle";
pub const ENTRY_SEED: &[u8] = b"entry";

/// Multipliers are basis points: 10_000 = 1.00x.
pub const BPS: u128 = 10_000;
pub const MIN_SETTLE_TIMEOUT: i64 = 3_600;
pub const MAX_SETTLE_TIMEOUT: i64 = 604_800;

pub const MAX_RAKE_BPS: u16 = 1_000;
pub const MAX_BATTLE_PLAYERS: u16 = 64;
pub const BATTLE_SETTLE_TIMEOUT: i64 = 86_400;

pub const BET_OPEN: u8 = 1;
pub const BET_WON: u8 = 2;
pub const BET_LOST: u8 = 3;
pub const BET_REFUNDED: u8 = 4;

pub const BATTLE_OPEN: u8 = 1;
pub const BATTLE_SETTLED: u8 = 2;
pub const BATTLE_CANCELLED: u8 = 3;

/// Invariant: vault.amount >= total_player_balance + bankroll + total_open_payout + total_battle_pot.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub quote_signer: Pubkey,
    pub resolver: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    /// Free house liquidity, not backing any open bet.
    pub bankroll: u64,
    pub total_player_balance: u64,
    /// Sum of max payouts (stake + house reservation) of open bets.
    pub total_open_payout: u64,
    pub total_battle_pot: u64,
    pub min_stake: u64,
    pub max_payout: u64,
    pub min_multiplier_bps: u32,
    pub max_multiplier_bps: u32,
    pub settle_timeout: i64,
    pub paused: bool,
    pub next_battle_id: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Config {
    pub fn liabilities(&self) -> Option<u64> {
        self.total_player_balance
            .checked_add(self.bankroll)?
            .checked_add(self.total_open_payout)?
            .checked_add(self.total_battle_pot)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Player {
    pub owner: Pubkey,
    pub balance: u64,
    /// Ephemeral key allowed to call place_bet only. Pubkey::default() = none.
    pub session_key: Pubkey,
    pub session_expiry: i64,
    pub session_max_stake: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub owner: Pubkey,
    /// DEX pool address of the traded asset.
    pub asset: [u8; 32],
    pub window_start: i64,
    pub window_end: i64,
    /// 18-decimal fixed point, stored for audit only.
    pub price_lo: u128,
    pub price_hi: u128,
    pub stake: u64,
    pub payout: u64,
    pub multiplier_bps: u32,
    pub status: u8,
    /// Snapshotted so later admin changes cannot delay a reclaim.
    pub settle_timeout: i64,
    pub rent_payer: Pubkey,
    pub nonce: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Battle {
    pub id: u64,
    pub entry_fee: u64,
    pub start_time: i64,
    pub end_time: i64,
    pub pot: u64,
    pub max_players: u16,
    pub player_count: u16,
    pub rake_bps: u16,
    pub status: u8,
    pub winner: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Entry {
    pub battle: Pubkey,
    pub owner: Pubkey,
    pub bump: u8,
}

#[event]
pub struct BetPlaced {
    pub bet: Pubkey,
    pub owner: Pubkey,
    pub asset: [u8; 32],
    pub window_start: i64,
    pub window_end: i64,
    pub price_lo: u128,
    pub price_hi: u128,
    pub stake: u64,
    pub payout: u64,
    pub multiplier_bps: u32,
    pub nonce: u64,
}

#[event]
pub struct BetSettled {
    pub bet: Pubkey,
    pub owner: Pubkey,
    pub won: bool,
    pub paid_out: u64,
}

#[event]
pub struct BetRefunded {
    pub bet: Pubkey,
    pub owner: Pubkey,
    pub stake: u64,
}

#[event]
pub struct BattleSettled {
    pub battle: Pubkey,
    pub id: u64,
    pub winner: Pubkey,
    pub prize: u64,
    pub rake: u64,
}
