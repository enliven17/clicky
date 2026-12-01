// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {
    AccessControlDefaultAdminRules
} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title BattlePool (sketch)
/// @notice Minimal head-to-head battle escrow: players pay an entry fee before the battle
///         starts, an off-chain resolver posts the winner after it ends, the winner claims
///         the pot minus rake. Unresolved or cancelled battles refund every entrant.
/// @dev Pull pattern throughout; no loops over players.
contract BattlePool is AccessControlDefaultAdminRules, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");

    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_RAKE_BPS = 1_000; // 10%
    uint16 public constant MAX_PLAYERS = 64;
    uint64 public constant SETTLE_TIMEOUT = 24 hours;

    enum Status {
        None,
        Open,
        Settled,
        Cancelled
    }

    /// @dev Two slots: [entryFee | startTime | endTime], [pot | maxPlayers | playerCount | rakeBps | status].
    struct Battle {
        uint128 entryFee;
        uint64 startTime;
        uint64 endTime;
        uint128 pot;
        uint16 maxPlayers;
        uint16 playerCount;
        uint16 rakeBps;
        Status status;
    }

    IERC20 public immutable usdc;

    uint256 public nextBattleId = 1;
    uint256 public accruedRake;
    mapping(uint256 => Battle) public battles;
    mapping(uint256 => address) public winnerOf;
    mapping(uint256 => mapping(address => bool)) public joined;
    mapping(address => uint256) public claimable;

    event BattleCreated(
        uint256 indexed battleId, uint128 entryFee, uint64 startTime, uint64 endTime, uint16 maxPlayers, uint16 rakeBps
    );
    event Joined(uint256 indexed battleId, address indexed player);
    event BattleSettled(uint256 indexed battleId, address indexed winner, uint256 prize, uint256 rake);
    event BattleCancelled(uint256 indexed battleId);
    event Refunded(uint256 indexed battleId, address indexed player, uint256 amount);
    event Claimed(address indexed player, address indexed to, uint256 amount);
    event RakeWithdrawn(address indexed to, uint256 amount);

    error ZeroAddress();
    error InvalidBattleParams();
    error BattleNotOpen(uint256 battleId);
    error BattleStarted(uint256 battleId);
    error BattleNotEnded(uint256 battleId);
    error SettlementExpired(uint256 battleId, uint256 deadline);
    error NotEnoughPlayers(uint256 battleId);
    error BattleFull(uint256 battleId);
    error AlreadyJoined(uint256 battleId, address player);
    error NotParticipant(uint256 battleId, address player);
    error NotRefundable(uint256 battleId);
    error NothingToClaim();

    constructor(IERC20 usdc_, address admin, uint48 adminDelay, address resolver)
        AccessControlDefaultAdminRules(adminDelay, admin)
    {
        if (address(usdc_) == address(0) || resolver == address(0)) revert ZeroAddress();
        usdc = usdc_;
        _grantRole(OPERATOR_ROLE, admin);
        _grantRole(RESOLVER_ROLE, resolver);
    }

    function createBattle(uint128 entryFee, uint64 startTime, uint64 endTime, uint16 maxPlayers, uint16 rakeBps)
        external
        onlyRole(OPERATOR_ROLE)
        returns (uint256 battleId)
    {
        if (
            entryFee == 0 || startTime <= block.timestamp || endTime <= startTime || maxPlayers < 2
                || maxPlayers > MAX_PLAYERS || rakeBps > MAX_RAKE_BPS || entryFee > type(uint128).max / maxPlayers
        ) revert InvalidBattleParams();
        battleId = nextBattleId++;
        battles[battleId] = Battle({
            entryFee: entryFee,
            startTime: startTime,
            endTime: endTime,
            pot: 0,
            maxPlayers: maxPlayers,
            playerCount: 0,
            rakeBps: rakeBps,
            status: Status.Open
        });
        emit BattleCreated(battleId, entryFee, startTime, endTime, maxPlayers, rakeBps);
    }

    function join(uint256 battleId) external nonReentrant whenNotPaused {
        Battle storage b = battles[battleId];
        if (b.status != Status.Open) revert BattleNotOpen(battleId);
        if (block.timestamp >= b.startTime) revert BattleStarted(battleId);
        if (b.playerCount >= b.maxPlayers) revert BattleFull(battleId);
        if (joined[battleId][msg.sender]) revert AlreadyJoined(battleId, msg.sender);

        uint128 fee = b.entryFee;
        joined[battleId][msg.sender] = true;
        unchecked {
            b.playerCount += 1; // bounded by maxPlayers
        }
        b.pot += fee;
        emit Joined(battleId, msg.sender);
        usdc.safeTransferFrom(msg.sender, address(this), fee);
    }

    /// @notice Resolver posts the winner after the battle ends and before the refund deadline.
    ///         At least two entrants are required. Prize is credited, not pushed.
    function settle(uint256 battleId, address winner) external onlyRole(RESOLVER_ROLE) {
        Battle storage b = battles[battleId];
        if (b.status != Status.Open) revert BattleNotOpen(battleId);
        if (block.timestamp < b.endTime) revert BattleNotEnded(battleId);
        uint256 deadline = uint256(b.endTime) + SETTLE_TIMEOUT;
        if (block.timestamp >= deadline) revert SettlementExpired(battleId, deadline);
        if (b.playerCount < 2) revert NotEnoughPlayers(battleId);
        if (!joined[battleId][winner]) revert NotParticipant(battleId, winner);

        uint256 pot = b.pot;
        uint256 rake = (pot * b.rakeBps) / BPS;
        uint256 prize = pot - rake;
        b.status = Status.Settled;
        winnerOf[battleId] = winner;
        accruedRake += rake;
        claimable[winner] += prize;
        emit BattleSettled(battleId, winner, prize, rake);
    }

    /// @notice Operator cancels an open battle (e.g. not enough players); entrants then refund.
    function cancel(uint256 battleId) external onlyRole(OPERATOR_ROLE) {
        Battle storage b = battles[battleId];
        if (b.status != Status.Open) revert BattleNotOpen(battleId);
        b.status = Status.Cancelled;
        emit BattleCancelled(battleId);
    }

    /// @notice Entrant pulls their fee back if cancelled, fewer than two players joined
    ///         by start, or the resolver missed SETTLE_TIMEOUT. The first refund cancels it.
    function refund(uint256 battleId) external nonReentrant {
        Battle storage b = battles[battleId];
        if (
            b.status == Status.Open
                && ((block.timestamp >= b.startTime && b.playerCount < 2)
                    || block.timestamp >= uint256(b.endTime) + SETTLE_TIMEOUT)
        ) {
            b.status = Status.Cancelled;
            emit BattleCancelled(battleId);
        }
        if (b.status != Status.Cancelled) revert NotRefundable(battleId);
        if (!joined[battleId][msg.sender]) revert NotParticipant(battleId, msg.sender);

        uint128 fee = b.entryFee;
        joined[battleId][msg.sender] = false;
        b.pot -= fee;
        emit Refunded(battleId, msg.sender, fee);
        usdc.safeTransfer(msg.sender, fee);
    }

    function claim(address to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        emit Claimed(msg.sender, to, amount);
        usdc.safeTransfer(to, amount);
    }

    function withdrawRake(address to) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = accruedRake;
        if (amount == 0) revert NothingToClaim();
        accruedRake = 0;
        emit RakeWithdrawn(to, amount);
        usdc.safeTransfer(to, amount);
    }

    function pause() external onlyRole(OPERATOR_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(OPERATOR_ROLE) {
        _unpause();
    }
}
