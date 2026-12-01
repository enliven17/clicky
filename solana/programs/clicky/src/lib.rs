//! clicky: tap-to-trade 5-second price grid, paid in USDC.
//!
//! Port of contracts/src/TapVault.sol + BattlePool.sol. Players hold an internal USDC balance in the
//! program vault. A bet is placed in a transaction co-signed by the off-chain quote signer (which
//! replaces the EIP-712 quote signature) and the player or its session key. The resolver settles
//! after the window closes; if it does not within `settle_timeout`, the player reclaims the stake.
//! Battles debit entry fees from the internal balance and pay the prize back into it.
//!
//! Invariant: vault.amount >= total_player_balance + bankroll + total_open_payout + total_battle_pot.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

pub mod errors;
pub mod state;

use errors::ClickyError;
use state::*;

declare_id!("GnX37RFgeHFD2c6CVXXjpNv6ZRPv6PXw5Pfkz9EvR4j7");

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct PlaceBetArgs {
    pub nonce: u64,
    pub asset: [u8; 32],
    pub window_start: i64,
    pub window_length: u32,
    pub price_lo: u128,
    pub price_hi: u128,
    pub stake: u64,
    pub multiplier_bps: u32,
    pub expiry: i64,
}

#[program]
pub mod clicky {
    use super::*;

    // ------------------------------------------------------------------ admin

    #[allow(clippy::too_many_arguments)]
    pub fn initialize(
        ctx: Context<Initialize>,
        quote_signer: Pubkey,
        resolver: Pubkey,
        min_stake: u64,
        max_payout: u64,
        min_mult_bps: u32,
        max_mult_bps: u32,
        settle_timeout: i64,
    ) -> Result<()> {
        require!(quote_signer != Pubkey::default() && resolver != Pubkey::default(), ClickyError::ZeroAddress);
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.quote_signer = quote_signer;
        c.resolver = resolver;
        c.usdc_mint = ctx.accounts.usdc_mint.key();
        c.vault = ctx.accounts.vault.key();
        c.next_battle_id = 1;
        c.bump = ctx.bumps.config;
        c.vault_bump = ctx.bumps.vault;
        set_limits_inner(c, min_stake, max_payout, min_mult_bps, max_mult_bps, settle_timeout)
    }

    pub fn set_limits(
        ctx: Context<AdminOnly>,
        min_stake: u64,
        max_payout: u64,
        min_mult_bps: u32,
        max_mult_bps: u32,
        settle_timeout: i64,
    ) -> Result<()> {
        set_limits_inner(&mut ctx.accounts.config, min_stake, max_payout, min_mult_bps, max_mult_bps, settle_timeout)
    }

    pub fn set_paused(ctx: Context<AdminOnly>, paused: bool) -> Result<()> {
        ctx.accounts.config.paused = paused;
        Ok(())
    }

    pub fn set_roles(ctx: Context<AdminOnly>, quote_signer: Pubkey, resolver: Pubkey) -> Result<()> {
        require!(quote_signer != Pubkey::default() && resolver != Pubkey::default(), ClickyError::ZeroAddress);
        let c = &mut ctx.accounts.config;
        c.quote_signer = quote_signer;
        c.resolver = resolver;
        Ok(())
    }

    pub fn fund_bankroll(ctx: Context<FundBankroll>, amount: u64) -> Result<()> {
        require!(amount > 0, ClickyError::ZeroAmount);
        let c = &mut ctx.accounts.config;
        c.bankroll = c.bankroll.checked_add(amount).ok_or(ClickyError::Overflow)?;
        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.admin_token.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.admin.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.usdc_mint.decimals,
        )
    }

    /// Free bankroll only: reservations backing open bets cannot be touched.
    pub fn withdraw_bankroll(ctx: Context<WithdrawBankroll>, amount: u64) -> Result<()> {
        require!(amount > 0, ClickyError::ZeroAmount);
        let c = &mut ctx.accounts.config;
        c.bankroll = c.bankroll.checked_sub(amount).ok_or(ClickyError::InsufficientBankroll)?;
        assert_solvent(c, ctx.accounts.vault.amount, amount)?;
        let bump = c.bump;
        vault_transfer(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.destination,
            &ctx.accounts.config,
            amount,
            bump,
        )
    }

    // ------------------------------------------------------------------ player funds

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, ClickyError::ZeroAmount);
        let c = &mut ctx.accounts.config;
        require!(!c.paused, ClickyError::Paused);
        init_player(&mut ctx.accounts.player, ctx.accounts.owner.key(), ctx.bumps.player);
        let p = &mut ctx.accounts.player;
        p.balance = p.balance.checked_add(amount).ok_or(ClickyError::Overflow)?;
        c.total_player_balance = c.total_player_balance.checked_add(amount).ok_or(ClickyError::Overflow)?;
        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.owner_token.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.usdc_mint.decimals,
        )
    }

    /// Not pausable so funds can always leave. Only the owner signs: session keys can never withdraw.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(amount > 0, ClickyError::ZeroAmount);
        let p = &mut ctx.accounts.player;
        p.balance = p.balance.checked_sub(amount).ok_or(ClickyError::InsufficientBalance)?;
        let c = &mut ctx.accounts.config;
        c.total_player_balance = c.total_player_balance.checked_sub(amount).ok_or(ClickyError::Overflow)?;
        assert_solvent(c, ctx.accounts.vault.amount, amount)?;
        let bump = c.bump;
        vault_transfer(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.destination,
            &ctx.accounts.config,
            amount,
            bump,
        )
    }

    // ------------------------------------------------------------------ session keys

    /// Authorizes a bounded ephemeral key to call place_bet only. key == default clears.
    pub fn set_session(ctx: Context<SetSession>, key: Pubkey, expiry: i64, max_stake: u64) -> Result<()> {
        let owner = ctx.accounts.owner.key();
        init_player(&mut ctx.accounts.player, owner, ctx.bumps.player);
        let p = &mut ctx.accounts.player;
        if key == Pubkey::default() {
            clear_session(p);
            return Ok(());
        }
        let now = Clock::get()?.unix_timestamp;
        require!(
            key != owner && expiry > now && max_stake >= ctx.accounts.config.min_stake,
            ClickyError::InvalidSession
        );
        p.session_key = key;
        p.session_expiry = expiry;
        p.session_max_stake = max_stake;
        Ok(())
    }

    pub fn revoke_session(ctx: Context<RevokeSession>) -> Result<()> {
        clear_session(&mut ctx.accounts.player);
        Ok(())
    }

    // ------------------------------------------------------------------ betting

    /// Debits the stake from the internal balance and reserves (payout - stake) from the free bankroll.
    pub fn place_bet(ctx: Context<PlaceBet>, args: PlaceBetArgs) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.config;
        let p = &mut ctx.accounts.player;
        require!(!c.paused, ClickyError::Paused);

        let authority = ctx.accounts.authority.key();
        if authority != p.owner {
            require!(p.session_key != Pubkey::default() && authority == p.session_key, ClickyError::NotAuthorized);
            require!(now <= p.session_expiry, ClickyError::SessionExpired);
            require!(args.stake <= p.session_max_stake, ClickyError::SessionStakeExceeded);
        }
        require!(now <= args.expiry, ClickyError::QuoteExpired);
        require!(now < args.window_start, ClickyError::WindowAlreadyStarted);
        require!(args.window_length > 0, ClickyError::InvalidWindow);
        require!(args.price_lo <= args.price_hi, ClickyError::InvalidBand);
        require!(args.stake >= c.min_stake, ClickyError::StakeOutOfRange);
        require!(
            args.multiplier_bps >= c.min_multiplier_bps && args.multiplier_bps <= c.max_multiplier_bps,
            ClickyError::MultiplierOutOfRange
        );

        // Rounds down: dust goes to the house, never more than quoted.
        let payout = u64::try_from(args.stake as u128 * args.multiplier_bps as u128 / BPS)
            .map_err(|_| ClickyError::PayoutTooLarge)?;
        require!(payout <= c.max_payout, ClickyError::PayoutTooLarge);
        require!(p.balance >= args.stake, ClickyError::InsufficientBalance);
        let reserve = payout.checked_sub(args.stake).ok_or(ClickyError::Overflow)?;
        require!(c.bankroll >= reserve, ClickyError::InsufficientBankroll);
        let window_end = args.window_start.checked_add(args.window_length as i64).ok_or(ClickyError::Overflow)?;

        p.balance -= args.stake;
        c.total_player_balance = c.total_player_balance.checked_sub(args.stake).ok_or(ClickyError::Overflow)?;
        c.bankroll -= reserve;
        c.total_open_payout = c.total_open_payout.checked_add(payout).ok_or(ClickyError::Overflow)?;

        let b = &mut ctx.accounts.bet;
        b.owner = p.owner;
        b.asset = args.asset;
        b.window_start = args.window_start;
        b.window_end = window_end;
        b.price_lo = args.price_lo;
        b.price_hi = args.price_hi;
        b.stake = args.stake;
        b.payout = payout;
        b.multiplier_bps = args.multiplier_bps;
        b.status = BET_OPEN;
        b.settle_timeout = c.settle_timeout;
        b.rent_payer = ctx.accounts.quote_signer.key();
        b.nonce = args.nonce;
        b.bump = ctx.bumps.bet;

        emit!(BetPlaced {
            bet: b.key(),
            owner: b.owner,
            asset: args.asset,
            window_start: args.window_start,
            window_end,
            price_lo: args.price_lo,
            price_hi: args.price_hi,
            stake: args.stake,
            payout,
            multiplier_bps: args.multiplier_bps,
            nonce: args.nonce,
        });
        Ok(())
    }

    /// Resolver settles after the window ends and before the reclaim deadline; winnings go to the
    /// internal balance. The bet account is closed (rent back to rent_payer). Re-placing the same
    /// nonce is not a replay risk: it needs a fresh quote_signer signature.
    pub fn settle_bet(ctx: Context<SettleBet>, won: bool) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.bet;
        require!(b.status == BET_OPEN, ClickyError::BetNotOpen);
        require!(now >= b.window_end, ClickyError::WindowNotEnded);
        let deadline = b.window_end.checked_add(b.settle_timeout).ok_or(ClickyError::Overflow)?;
        require!(now < deadline, ClickyError::SettlementExpired);

        let c = &mut ctx.accounts.config;
        c.total_open_payout = c.total_open_payout.checked_sub(b.payout).ok_or(ClickyError::Overflow)?;
        if won {
            b.status = BET_WON;
            let p = &mut ctx.accounts.player;
            p.balance = p.balance.checked_add(b.payout).ok_or(ClickyError::Overflow)?;
            c.total_player_balance = c.total_player_balance.checked_add(b.payout).ok_or(ClickyError::Overflow)?;
        } else {
            b.status = BET_LOST;
            c.bankroll = c.bankroll.checked_add(b.payout).ok_or(ClickyError::Overflow)?;
        }
        emit!(BetSettled { bet: b.key(), owner: b.owner, won, paid_out: if won { b.payout } else { 0 } });
        Ok(())
    }

    /// Resolver missed the settle window: the player takes the stake back and the reservation is released.
    pub fn reclaim_stake(ctx: Context<ReclaimStake>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.bet;
        require!(b.status == BET_OPEN, ClickyError::BetNotOpen);
        let reclaim_at = b.window_end.checked_add(b.settle_timeout).ok_or(ClickyError::Overflow)?;
        require!(now >= reclaim_at, ClickyError::SettleTimeoutNotReached);

        b.status = BET_REFUNDED;
        let c = &mut ctx.accounts.config;
        c.total_open_payout = c.total_open_payout.checked_sub(b.payout).ok_or(ClickyError::Overflow)?;
        c.bankroll = c.bankroll.checked_add(b.payout - b.stake).ok_or(ClickyError::Overflow)?;
        c.total_player_balance = c.total_player_balance.checked_add(b.stake).ok_or(ClickyError::Overflow)?;
        let p = &mut ctx.accounts.player;
        p.balance = p.balance.checked_add(b.stake).ok_or(ClickyError::Overflow)?;
        emit!(BetRefunded { bet: b.key(), owner: b.owner, stake: b.stake });
        Ok(())
    }

    // ------------------------------------------------------------------ battles

    pub fn create_battle(
        ctx: Context<CreateBattle>,
        entry_fee: u64,
        start_time: i64,
        end_time: i64,
        max_players: u16,
        rake_bps: u16,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            entry_fee > 0
                && start_time > now
                && end_time > start_time
                && (2..=MAX_BATTLE_PLAYERS).contains(&max_players)
                && rake_bps <= MAX_RAKE_BPS
                && entry_fee <= u64::MAX / max_players as u64,
            ClickyError::InvalidBattleParams
        );
        let c = &mut ctx.accounts.config;
        let b = &mut ctx.accounts.battle;
        b.id = c.next_battle_id;
        b.entry_fee = entry_fee;
        b.start_time = start_time;
        b.end_time = end_time;
        b.max_players = max_players;
        b.rake_bps = rake_bps;
        b.status = BATTLE_OPEN;
        b.bump = ctx.bumps.battle;
        c.next_battle_id = c.next_battle_id.checked_add(1).ok_or(ClickyError::Overflow)?;
        Ok(())
    }

    /// The entry PDA's existence is the "joined" flag, so joining twice fails at init.
    pub fn join_battle(ctx: Context<JoinBattle>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.config;
        let b = &mut ctx.accounts.battle;
        let p = &mut ctx.accounts.player;
        require!(!c.paused, ClickyError::Paused);
        require!(b.status == BATTLE_OPEN, ClickyError::BattleNotOpen);
        require!(now < b.start_time, ClickyError::BattleStarted);
        require!(b.player_count < b.max_players, ClickyError::BattleFull);

        let fee = b.entry_fee;
        p.balance = p.balance.checked_sub(fee).ok_or(ClickyError::InsufficientBalance)?;
        c.total_player_balance = c.total_player_balance.checked_sub(fee).ok_or(ClickyError::Overflow)?;
        c.total_battle_pot = c.total_battle_pot.checked_add(fee).ok_or(ClickyError::Overflow)?;
        b.pot = b.pot.checked_add(fee).ok_or(ClickyError::Overflow)?;
        b.player_count += 1;

        let e = &mut ctx.accounts.entry;
        e.battle = b.key();
        e.owner = ctx.accounts.owner.key();
        e.bump = ctx.bumps.entry;
        Ok(())
    }

    pub fn settle_battle(ctx: Context<SettleBattle>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.battle;
        require!(b.status == BATTLE_OPEN, ClickyError::BattleNotOpen);
        require!(now >= b.end_time, ClickyError::BattleNotEnded);
        let deadline = b.end_time.checked_add(BATTLE_SETTLE_TIMEOUT).ok_or(ClickyError::Overflow)?;
        require!(now < deadline, ClickyError::SettlementExpired);
        require!(b.player_count >= 2, ClickyError::NotEnoughPlayers);

        let pot = b.pot;
        let rake = u64::try_from(pot as u128 * b.rake_bps as u128 / BPS).map_err(|_| ClickyError::Overflow)?;
        let prize = pot - rake;
        let c = &mut ctx.accounts.config;
        let w = &mut ctx.accounts.winner_player;
        c.total_battle_pot = c.total_battle_pot.checked_sub(pot).ok_or(ClickyError::Overflow)?;
        c.bankroll = c.bankroll.checked_add(rake).ok_or(ClickyError::Overflow)?;
        c.total_player_balance = c.total_player_balance.checked_add(prize).ok_or(ClickyError::Overflow)?;
        w.balance = w.balance.checked_add(prize).ok_or(ClickyError::Overflow)?;
        b.status = BATTLE_SETTLED;
        b.winner = w.owner;
        emit!(BattleSettled { battle: b.key(), id: b.id, winner: w.owner, prize, rake });
        Ok(())
    }

    pub fn cancel_battle(ctx: Context<CancelBattle>) -> Result<()> {
        let b = &mut ctx.accounts.battle;
        require!(b.status == BATTLE_OPEN, ClickyError::BattleNotOpen);
        b.status = BATTLE_CANCELLED;
        Ok(())
    }

    /// Refundable if cancelled, fewer than two joined by start, or the resolver missed its deadline.
    /// The first refund performs the auto-cancel.
    pub fn refund_battle_entry(ctx: Context<RefundBattleEntry>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let b = &mut ctx.accounts.battle;
        let deadline = b.end_time.checked_add(BATTLE_SETTLE_TIMEOUT).ok_or(ClickyError::Overflow)?;
        if b.status == BATTLE_OPEN && ((now >= b.start_time && b.player_count < 2) || now >= deadline) {
            b.status = BATTLE_CANCELLED;
        }
        require!(b.status == BATTLE_CANCELLED, ClickyError::NotRefundable);

        let fee = b.entry_fee;
        b.pot = b.pot.checked_sub(fee).ok_or(ClickyError::Overflow)?;
        let c = &mut ctx.accounts.config;
        c.total_battle_pot = c.total_battle_pot.checked_sub(fee).ok_or(ClickyError::Overflow)?;
        c.total_player_balance = c.total_player_balance.checked_add(fee).ok_or(ClickyError::Overflow)?;
        let p = &mut ctx.accounts.player;
        p.balance = p.balance.checked_add(fee).ok_or(ClickyError::Overflow)?;
        Ok(())
    }
}

// ------------------------------------------------------------------ helpers

fn set_limits_inner(
    c: &mut Config,
    min_stake: u64,
    max_payout: u64,
    min_mult_bps: u32,
    max_mult_bps: u32,
    settle_timeout: i64,
) -> Result<()> {
    require!(
        min_stake > 0
            && max_payout >= min_stake
            && min_mult_bps as u128 >= BPS
            && max_mult_bps >= min_mult_bps
            && (MIN_SETTLE_TIMEOUT..=MAX_SETTLE_TIMEOUT).contains(&settle_timeout),
        ClickyError::InvalidLimits
    );
    c.min_stake = min_stake;
    c.max_payout = max_payout;
    c.min_multiplier_bps = min_mult_bps;
    c.max_multiplier_bps = max_mult_bps;
    c.settle_timeout = settle_timeout;
    Ok(())
}

/// Fills a player account created by init_if_needed (owner is default only on first use).
fn init_player(p: &mut Player, owner: Pubkey, bump: u8) {
    if p.owner == Pubkey::default() {
        p.owner = owner;
        p.bump = bump;
    }
}

fn clear_session(p: &mut Player) {
    p.session_key = Pubkey::default();
    p.session_expiry = 0;
    p.session_max_stake = 0;
}

/// Accounting has already been debited; the vault must still cover every liability after `outflow` leaves.
fn assert_solvent(c: &Config, vault_amount: u64, outflow: u64) -> Result<()> {
    let after = vault_amount.checked_sub(outflow).ok_or(ClickyError::VaultInsolvent)?;
    require!(after >= c.liabilities().ok_or(ClickyError::Overflow)?, ClickyError::VaultInsolvent);
    Ok(())
}

fn vault_transfer<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    to: &Account<'info, TokenAccount>,
    config: &Account<'info, Config>,
    amount: u64,
    bump: u8,
) -> Result<()> {
    let seeds: &[&[u8]] = &[CONFIG_SEED, &[bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: config.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

// ------------------------------------------------------------------ accounts

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init, payer = admin, seeds = [VAULT_SEED], bump,
        token::mint = usdc_mint, token::authority = config, token::token_program = token_program
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ClickyError::NotAuthorized)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct FundBankroll<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut, seeds = [CONFIG_SEED], bump = config.bump,
        has_one = admin @ ClickyError::NotAuthorized, has_one = usdc_mint, has_one = vault
    )]
    pub config: Account<'info, Config>,
    #[account(mut, token::mint = usdc_mint, token::authority = admin)]
    pub admin_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawBankroll<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut, seeds = [CONFIG_SEED], bump = config.bump,
        has_one = admin @ ClickyError::NotAuthorized, has_one = usdc_mint, has_one = vault
    )]
    pub config: Account<'info, Config>,
    #[account(mut, token::mint = usdc_mint)]
    pub destination: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub owner: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint, has_one = vault)]
    pub config: Account<'info, Config>,
    #[account(
        init_if_needed, payer = payer, space = 8 + Player::INIT_SPACE,
        seeds = [PLAYER_SEED, owner.key().as_ref()], bump
    )]
    pub player: Account<'info, Player>,
    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint, has_one = vault)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, token::mint = usdc_mint)]
    pub destination: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub usdc_mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SetSession<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub owner: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init_if_needed, payer = payer, space = 8 + Player::INIT_SPACE,
        seeds = [PLAYER_SEED, owner.key().as_ref()], bump
    )]
    pub player: Account<'info, Player>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RevokeSession<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
}

#[derive(Accounts)]
#[instruction(args: PlaceBetArgs)]
pub struct PlaceBet<'info> {
    /// Co-signing replaces the EIP-712 quote signature; it also pays the bet rent and the tx fee.
    #[account(mut)]
    pub quote_signer: Signer<'info>,
    /// The owner, or the owner's session key.
    pub authority: Signer<'info>,
    /// CHECK: the player's wallet; bound to `player` through its PDA seeds.
    pub owner: UncheckedAccount<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = quote_signer @ ClickyError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(
        init, payer = quote_signer, space = 8 + Bet::INIT_SPACE,
        seeds = [BET_SEED, owner.key().as_ref(), &args.nonce.to_le_bytes()], bump
    )]
    pub bet: Account<'info, Bet>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleBet<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, close = rent_payer)]
    pub bet: Account<'info, Bet>,
    /// CHECK: receives the bet rent; must be the account that paid it.
    #[account(mut, address = bet.rent_payer)]
    pub rent_payer: UncheckedAccount<'info>,
    #[account(mut, seeds = [PLAYER_SEED, bet.owner.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = resolver @ ClickyError::NotAuthorized)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct ReclaimStake<'info> {
    pub owner: Signer<'info>,
    #[account(mut, close = rent_payer, has_one = owner @ ClickyError::NotAuthorized)]
    pub bet: Account<'info, Bet>,
    /// CHECK: receives the bet rent; must be the account that paid it.
    #[account(mut, address = bet.rent_payer)]
    pub rent_payer: UncheckedAccount<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct CreateBattle<'info> {
    /// The admin, or the resolver acting as battle operator so rounds can be scheduled without the admin key.
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        mut, seeds = [CONFIG_SEED], bump = config.bump,
        constraint = admin.key() == config.admin || admin.key() == config.resolver @ ClickyError::NotAuthorized
    )]
    pub config: Account<'info, Config>,
    #[account(
        init, payer = admin, space = 8 + Battle::INIT_SPACE,
        seeds = [BATTLE_SEED, &config.next_battle_id.to_le_bytes()], bump
    )]
    pub battle: Account<'info, Battle>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinBattle<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub owner: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub battle: Account<'info, Battle>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(
        init, payer = payer, space = 8 + Entry::INIT_SPACE,
        seeds = [ENTRY_SEED, battle.key().as_ref(), owner.key().as_ref()], bump
    )]
    pub entry: Account<'info, Entry>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleBattle<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = resolver @ ClickyError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub battle: Account<'info, Battle>,
    #[account(mut, seeds = [PLAYER_SEED, winner_player.owner.as_ref()], bump = winner_player.bump)]
    pub winner_player: Account<'info, Player>,
    /// Proves the winner joined this battle.
    #[account(seeds = [ENTRY_SEED, battle.key().as_ref(), winner_player.owner.as_ref()], bump = winner_entry.bump)]
    pub winner_entry: Account<'info, Entry>,
}

#[derive(Accounts)]
pub struct CancelBattle<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ClickyError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub battle: Account<'info, Battle>,
}

#[derive(Accounts)]
pub struct RefundBattleEntry<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub battle: Account<'info, Battle>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(
        mut, close = owner,
        seeds = [ENTRY_SEED, battle.key().as_ref(), owner.key().as_ref()], bump = entry.bump
    )]
    pub entry: Account<'info, Entry>,
}
