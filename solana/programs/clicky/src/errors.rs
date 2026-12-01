use anchor_lang::prelude::*;

#[error_code]
pub enum ClickyError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Zero address not allowed")]
    ZeroAddress,
    #[msg("Program is paused")]
    Paused,
    #[msg("Insufficient player balance")]
    InsufficientBalance,
    #[msg("Insufficient free bankroll")]
    InsufficientBankroll,
    #[msg("Vault would not cover liabilities")]
    VaultInsolvent,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Invalid limits")]
    InvalidLimits,
    #[msg("Invalid session parameters")]
    InvalidSession,
    #[msg("Signer is neither the owner nor its session key")]
    NotAuthorized,
    #[msg("Session key expired")]
    SessionExpired,
    #[msg("Stake exceeds session max stake")]
    SessionStakeExceeded,
    #[msg("Quote expired")]
    QuoteExpired,
    #[msg("Window already started")]
    WindowAlreadyStarted,
    #[msg("Invalid window")]
    InvalidWindow,
    #[msg("Invalid price band")]
    InvalidBand,
    #[msg("Stake below minimum")]
    StakeOutOfRange,
    #[msg("Multiplier out of range")]
    MultiplierOutOfRange,
    #[msg("Payout above maximum")]
    PayoutTooLarge,
    #[msg("Bet is not open")]
    BetNotOpen,
    #[msg("Bet window has not ended")]
    WindowNotEnded,
    #[msg("Settlement deadline passed")]
    SettlementExpired,
    #[msg("Settle timeout not reached")]
    SettleTimeoutNotReached,
    #[msg("Invalid battle parameters")]
    InvalidBattleParams,
    #[msg("Battle is not open")]
    BattleNotOpen,
    #[msg("Battle already started")]
    BattleStarted,
    #[msg("Battle has not ended")]
    BattleNotEnded,
    #[msg("Battle is full")]
    BattleFull,
    #[msg("Not enough players")]
    NotEnoughPlayers,
    #[msg("Battle entry not refundable")]
    NotRefundable,
}
