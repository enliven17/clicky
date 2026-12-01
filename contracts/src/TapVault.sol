// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {
    AccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title TapVault
/// @notice Escrow for "One More Tap": players hold an internal USDC balance and place
///         bets on grid cells using quotes signed by an off-chain quote signer. An
///         off-chain resolver settles each bet after its time window closes.
/// @dev Accounting (all amounts in USDC base units, 6 decimals on Arc):
///        usdc.balanceOf(this) >= totalPlayerBalance + bankroll + totalOpenPayout
///      - totalPlayerBalance: sum of withdrawable player balances
///      - bankroll: free house liquidity, not backing any open bet
///      - totalOpenPayout: sum of max payouts of open bets (stake + house reservation)
///      Winnings are credited to the internal balance (pull pattern), so a blocklisted
///      or reverting recipient can never block settlement.
contract TapVault is AccessControlDefaultAdminRules, Pausable, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------- constants

    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");
    bytes32 public constant QUOTE_SIGNER_ROLE = keccak256("QUOTE_SIGNER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    /// @notice Multipliers are expressed in basis points: 10_000 = 1.00x.
    uint256 public constant BPS = 10_000;
    /// @notice Informational: quote price bands use 8 fixed decimals (Pyth/Chainlink style).
    uint8 public constant PRICE_DECIMALS = 8;
    uint256 public constant MAX_BATCH = 100;
    uint256 public constant MIN_SETTLE_TIMEOUT = 1 hours;
    uint256 public constant MAX_SETTLE_TIMEOUT = 7 days;

    bytes32 public constant QUOTE_TYPEHASH = keccak256(
        "Quote(address player,bytes32 assetId,uint64 windowStart,uint32 windowLength,int256 priceLo,int256 priceHi,uint256 stake,uint32 multiplierBps,uint64 expiry,uint256 nonce)"
    );

    // ---------------------------------------------------------------- types

    /// @notice Off-chain quote for one grid cell, signed by a QUOTE_SIGNER_ROLE holder.
    struct Quote {
        address player;
        bytes32 assetId; // e.g. keccak256("BTC-USD")
        uint64 windowStart; // unix seconds, must be in the future when placed
        uint32 windowLength; // seconds (5 for the default grid)
        int256 priceLo; // band low, PRICE_DECIMALS fixed point, inclusive
        int256 priceHi; // band high, PRICE_DECIMALS fixed point, inclusive
        uint256 stake; // USDC base units
        uint32 multiplierBps; // payout = stake * multiplierBps / BPS
        uint64 expiry; // quote must be used at or before this timestamp
        uint256 nonce; // per-player, any unused value (random nonces allow parallel quotes)
    }

    enum Status {
        None,
        Open,
        Won,
        Lost,
        Refunded
    }

    /// @dev Two slots: [player | windowEnd | status | settleTimeout], [stake | payout].
    ///      settleTimeout is snapshotted so later admin changes cannot delay a reclaim.
    struct Bet {
        address player;
        uint64 windowEnd;
        Status status;
        uint24 settleTimeout;
        uint128 stake;
        uint128 payout;
    }

    /// @notice Bounded session key authorized by a player solely to call `placeBet`.
    struct Session {
        address key;
        uint64 expiry;
        uint128 maxStakePerBet;
    }

    // ---------------------------------------------------------------- storage

    IERC20 public immutable usdc;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(uint256 => bool)) public nonceUsed;
    mapping(uint256 => Bet) public bets;
    mapping(address => Session) public sessions;

    uint256 public nextBetId = 1;
    uint256 public bankroll;
    uint256 public totalPlayerBalance;
    uint256 public totalOpenPayout;

    uint256 public minStake;
    uint256 public maxPayout;
    uint32 public minMultiplierBps;
    uint32 public maxMultiplierBps;
    uint24 public settleTimeout;

    // ---------------------------------------------------------------- events

    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, address indexed to, uint256 amount);
    event BankrollFunded(address indexed from, uint256 amount);
    event BankrollWithdrawn(address indexed to, uint256 amount);
    event BetPlaced(
        uint256 indexed betId, address indexed player, bytes32 indexed assetId, Quote quote, uint256 payout
    );
    event BetSettled(uint256 indexed betId, address indexed player, bool won, uint256 paidOut);
    event BetRefunded(uint256 indexed betId, address indexed player, uint256 stake);
    event LimitsUpdated(
        uint256 minStake, uint256 maxPayout, uint32 minMultiplierBps, uint32 maxMultiplierBps, uint24 settleTimeout
    );
    event SessionUpdated(address indexed player, address indexed sessionKey, uint64 expiry, uint128 maxStakePerBet);

    // ---------------------------------------------------------------- errors

    error ZeroAddress();
    error ZeroAmount();
    error InsufficientBalance(uint256 available, uint256 required);
    error InsufficientBankroll(uint256 available, uint256 required);
    error NotQuotePlayer(address caller, address player);
    error InvalidSession();
    error SessionExpired(uint64 expiry, uint256 nowTs);
    error SessionStakeExceeded(uint256 stake, uint128 maxStake);
    error InvalidSignature();
    error QuoteExpired(uint64 expiry, uint256 nowTs);
    error WindowAlreadyStarted(uint64 windowStart, uint256 nowTs);
    error InvalidWindow();
    error InvalidBand();
    error NonceAlreadyUsed(address player, uint256 nonce);
    error StakeOutOfRange(uint256 stake);
    error MultiplierOutOfRange(uint32 multiplierBps);
    error PayoutTooLarge(uint256 payout, uint256 maxPayout);
    error BetNotOpen(uint256 betId);
    error WindowNotEnded(uint256 betId, uint64 windowEnd);
    error SettlementExpired(uint256 betId, uint256 deadline);
    error SettleTimeoutNotReached(uint256 betId, uint256 reclaimableAt);
    error NotBetPlayer(uint256 betId);
    error LengthMismatch();
    error BatchTooLarge();
    error InvalidLimits();

    // ---------------------------------------------------------------- constructor

    constructor(IERC20 usdc_, address admin, uint48 adminDelay, address quoteSigner, address resolver)
        AccessControlDefaultAdminRules(adminDelay, admin)
        EIP712("OneMoreTap", "1")
    {
        if (address(usdc_) == address(0) || quoteSigner == address(0) || resolver == address(0)) {
            revert ZeroAddress();
        }
        usdc = usdc_;
        _grantRole(QUOTE_SIGNER_ROLE, quoteSigner);
        _grantRole(RESOLVER_ROLE, resolver);
        _grantRole(PAUSER_ROLE, admin);

        // Defaults mirror src/grid.ts (MIN_MULT 1.1, MAX_MULT 99).
        _setLimits(1e5, 10_000e6, 11_000, 990_000, 1 hours); // 0.10 USDC min stake, 10k USDC max payout, 1h reclaim timeout
    }

    // ---------------------------------------------------------------- player funds

    /// @notice Move USDC from the caller's wallet into their internal balance. Requires approve.
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        if (amount == 0) revert ZeroAmount();
        balanceOf[msg.sender] += amount;
        totalPlayerBalance += amount;
        emit Deposited(msg.sender, amount);
        usdc.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Withdraw from the internal balance. Not pausable so funds can always leave.
    function withdraw(uint256 amount, address to) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (to == address(0)) revert ZeroAddress();
        uint256 bal = balanceOf[msg.sender];
        if (bal < amount) revert InsufficientBalance(bal, amount);
        unchecked {
            balanceOf[msg.sender] = bal - amount;
            totalPlayerBalance -= amount;
        }
        emit Withdrawn(msg.sender, to, amount);
        usdc.safeTransfer(to, amount);
    }

    // ---------------------------------------------------------------- house liquidity

    function fundBankroll(uint256 amount) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        if (amount == 0) revert ZeroAmount();
        bankroll += amount;
        emit BankrollFunded(msg.sender, amount);
        usdc.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Withdraw free bankroll only; reservations backing open bets cannot be touched.
    function withdrawBankroll(uint256 amount, address to) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        if (amount == 0) revert ZeroAmount();
        if (to == address(0)) revert ZeroAddress();
        uint256 free = bankroll;
        if (free < amount) revert InsufficientBankroll(free, amount);
        unchecked {
            bankroll = free - amount;
        }
        emit BankrollWithdrawn(to, amount);
        usdc.safeTransfer(to, amount);
    }

    // ---------------------------------------------------------------- session keys

    /// @notice Authorize a bounded ephemeral key to call `placeBet` on the caller's behalf.
    ///         Session keys can never call `withdraw` or `reclaimStake`.
    function setSession(address key, uint64 expiry, uint128 maxStakePerBet) external {
        if (key == address(0)) {
            delete sessions[msg.sender];
            emit SessionUpdated(msg.sender, address(0), 0, 0);
            return;
        }
        if (key == msg.sender || expiry <= block.timestamp || maxStakePerBet < minStake) {
            revert InvalidSession();
        }
        sessions[msg.sender] = Session({key: key, expiry: expiry, maxStakePerBet: maxStakePerBet});
        emit SessionUpdated(msg.sender, key, expiry, maxStakePerBet);
    }

    /// @notice Immediately revoke the caller's active session key.
    function revokeSession() external {
        delete sessions[msg.sender];
        emit SessionUpdated(msg.sender, address(0), 0, 0);
    }

    // ---------------------------------------------------------------- betting

    /// @notice Place a bet using a signed quote. Debits the stake from the internal balance
    ///         and reserves (payout - stake) from the free bankroll.
    /// @dev No external calls: the full max payout is escrowed in internal accounting.
    function placeBet(Quote calldata q, bytes calldata signature)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 betId)
    {
        // --- checks (cheap first)
        if (msg.sender != q.player) {
            Session memory s = sessions[q.player];
            if (s.key == address(0) || s.key != msg.sender) revert NotQuotePlayer(msg.sender, q.player);
            if (block.timestamp > s.expiry) revert SessionExpired(s.expiry, block.timestamp);
            if (q.stake > s.maxStakePerBet) revert SessionStakeExceeded(q.stake, s.maxStakePerBet);
        }
        if (block.timestamp > q.expiry) revert QuoteExpired(q.expiry, block.timestamp);
        if (block.timestamp >= q.windowStart) revert WindowAlreadyStarted(q.windowStart, block.timestamp);
        if (q.windowLength == 0) revert InvalidWindow();
        if (q.priceLo > q.priceHi) revert InvalidBand();
        if (q.stake < minStake) revert StakeOutOfRange(q.stake);
        if (q.multiplierBps < minMultiplierBps || q.multiplierBps > maxMultiplierBps) {
            revert MultiplierOutOfRange(q.multiplierBps);
        }
        if (nonceUsed[q.player][q.nonce]) revert NonceAlreadyUsed(q.player, q.nonce);

        // Rounds down: dust goes to the house, never more than quoted.
        uint256 payout = (q.stake * q.multiplierBps) / BPS;
        if (payout > maxPayout) revert PayoutTooLarge(payout, maxPayout);

        address signer = ECDSA.recover(_hashTypedDataV4(_hashQuote(q)), signature);
        if (!hasRole(QUOTE_SIGNER_ROLE, signer)) revert InvalidSignature();

        uint256 bal = balanceOf[q.player];
        if (bal < q.stake) revert InsufficientBalance(bal, q.stake);
        uint256 reserve = payout - q.stake; // multiplier >= minMultiplierBps >= BPS, so no underflow
        uint256 free = bankroll;
        if (free < reserve) revert InsufficientBankroll(free, reserve);

        // --- effects
        nonceUsed[q.player][q.nonce] = true;
        unchecked {
            balanceOf[q.player] = bal - q.stake;
            totalPlayerBalance -= q.stake;
            bankroll = free - reserve;
        }
        totalOpenPayout += payout;

        betId = nextBetId++;
        // stake <= payout <= maxPayout <= uint128.max (enforced in _setLimits), so casts are safe.
        bets[betId] = Bet({
            player: q.player,
            windowEnd: q.windowStart + q.windowLength,
            status: Status.Open,
            settleTimeout: settleTimeout,
            // forge-lint: disable-next-line(unsafe-typecast)
            stake: uint128(q.stake),
            // forge-lint: disable-next-line(unsafe-typecast)
            payout: uint128(payout)
        });

        emit BetPlaced(betId, q.player, q.assetId, q, payout);
    }

    /// @notice Resolver settles after the window ends and before the reclaim deadline.
    ///         Winnings go to the internal balance.
    function settleBet(uint256 betId, bool won) external onlyRole(RESOLVER_ROLE) {
        _settle(betId, won);
    }

    /// @notice Batch settlement, bounded by MAX_BATCH.
    function settleBets(uint256[] calldata betIds, bool[] calldata won) external onlyRole(RESOLVER_ROLE) {
        uint256 n = betIds.length;
        if (n != won.length) revert LengthMismatch();
        if (n > MAX_BATCH) revert BatchTooLarge();
        for (uint256 i; i < n; ++i) {
            _settle(betIds[i], won[i]);
        }
    }

    /// @notice If the resolver has not settled within `settleTimeout` after the window ended,
    ///         the player reclaims the stake and the house reservation is released.
    function reclaimStake(uint256 betId) external {
        Bet storage b = bets[betId];
        if (b.status != Status.Open) revert BetNotOpen(betId);
        if (b.player != msg.sender) revert NotBetPlayer(betId);
        uint256 reclaimAt = uint256(b.windowEnd) + b.settleTimeout;
        if (block.timestamp < reclaimAt) revert SettleTimeoutNotReached(betId, reclaimAt);

        uint256 stake = b.stake;
        uint256 payout = b.payout;
        b.status = Status.Refunded;
        totalOpenPayout -= payout;
        bankroll += payout - stake;
        balanceOf[msg.sender] += stake;
        totalPlayerBalance += stake;
        emit BetRefunded(betId, msg.sender, stake);
    }

    // ---------------------------------------------------------------- admin

    function setLimits(
        uint256 minStake_,
        uint256 maxPayout_,
        uint32 minMultiplierBps_,
        uint32 maxMultiplierBps_,
        uint24 settleTimeout_
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setLimits(minStake_, maxPayout_, minMultiplierBps_, maxMultiplierBps_, settleTimeout_);
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    // ---------------------------------------------------------------- views

    function hashQuote(Quote calldata q) external view returns (bytes32) {
        return _hashTypedDataV4(_hashQuote(q));
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function reclaimableAt(uint256 betId) external view returns (uint256) {
        Bet storage b = bets[betId];
        return uint256(b.windowEnd) + b.settleTimeout;
    }

    // ---------------------------------------------------------------- internal

    function _settle(uint256 betId, bool won) internal {
        Bet storage b = bets[betId];
        if (b.status != Status.Open) revert BetNotOpen(betId);
        if (block.timestamp < b.windowEnd) revert WindowNotEnded(betId, b.windowEnd);
        uint256 deadline = uint256(b.windowEnd) + b.settleTimeout;
        if (block.timestamp >= deadline) revert SettlementExpired(betId, deadline);

        address player = b.player;
        uint256 payout = b.payout;
        totalOpenPayout -= payout;
        if (won) {
            b.status = Status.Won;
            balanceOf[player] += payout;
            totalPlayerBalance += payout;
        } else {
            b.status = Status.Lost;
            bankroll += payout; // stake + released reservation
        }
        emit BetSettled(betId, player, won, won ? payout : 0);
    }

    function _setLimits(
        uint256 minStake_,
        uint256 maxPayout_,
        uint32 minMultiplierBps_,
        uint32 maxMultiplierBps_,
        uint24 settleTimeout_
    ) internal {
        if (
            minStake_ == 0 || maxPayout_ < minStake_ || maxPayout_ > type(uint128).max || minMultiplierBps_ < BPS
                || maxMultiplierBps_ < minMultiplierBps_ || settleTimeout_ < MIN_SETTLE_TIMEOUT
                || settleTimeout_ > MAX_SETTLE_TIMEOUT
        ) revert InvalidLimits();
        minStake = minStake_;
        maxPayout = maxPayout_;
        minMultiplierBps = minMultiplierBps_;
        maxMultiplierBps = maxMultiplierBps_;
        settleTimeout = settleTimeout_;
        emit LimitsUpdated(minStake_, maxPayout_, minMultiplierBps_, maxMultiplierBps_, settleTimeout_);
    }

    function _hashQuote(Quote calldata q) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                QUOTE_TYPEHASH,
                q.player,
                q.assetId,
                q.windowStart,
                q.windowLength,
                q.priceLo,
                q.priceHi,
                q.stake,
                q.multiplierBps,
                q.expiry,
                q.nonce
            )
        );
    }
}
