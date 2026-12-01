// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TapVault} from "../../src/TapVault.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";

contract TapVaultHandler is Test {
    TapVault public vault;
    MockUSDC public usdc;
    address public resolver;
    uint256 internal signerKey;

    address[] public players;
    uint256[] public openIds;
    uint256 internal nonce;

    constructor(TapVault vault_, MockUSDC usdc_, address resolver_, uint256 signerKey_) {
        vault = vault_;
        usdc = usdc_;
        resolver = resolver_;
        signerKey = signerKey_;
        for (uint256 i; i < 3; ++i) {
            address p = makeAddr(string(abi.encodePacked("p", vm.toString(i))));
            players.push(p);
            vm.prank(p);
            usdc.approve(address(vault), type(uint256).max);
        }
    }

    function playerCount() external view returns (uint256) {
        return players.length;
    }

    function deposit(uint256 who, uint256 amount) external {
        address p = players[who % players.length];
        amount = bound(amount, 1, 1_000e6);
        usdc.mint(p, amount);
        vm.prank(p);
        vault.deposit(amount);
    }

    function withdraw(uint256 who, uint256 amount) external {
        address p = players[who % players.length];
        uint256 bal = vault.balanceOf(p);
        if (bal == 0) return;
        amount = bound(amount, 1, bal);
        vm.prank(p);
        vault.withdraw(amount, p);
    }

    function placeBet(uint256 who, uint256 stake, uint32 multBps) external {
        address p = players[who % players.length];
        uint256 bal = vault.balanceOf(p);
        if (bal < vault.minStake()) return;
        stake = bound(stake, vault.minStake(), bal);
        multBps = uint32(bound(multBps, 11_000, 990_000));
        uint256 payout = (stake * multBps) / 10_000;
        if (payout > vault.maxPayout() || payout - stake > vault.bankroll()) return;

        TapVault.Quote memory q = TapVault.Quote({
            player: p,
            assetId: keccak256("BTC-USD"),
            windowStart: uint64(block.timestamp + 5),
            windowLength: 5,
            priceLo: 1e8,
            priceHi: 2e8,
            stake: stake,
            multiplierBps: multBps,
            expiry: uint64(block.timestamp + 2),
            nonce: ++nonce
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, vault.hashQuote(q));
        vm.prank(p);
        openIds.push(vault.placeBet(q, abi.encodePacked(r, s, v)));
    }

    function placeBetViaSession(uint256 who, uint256 stake, uint32 multBps) external {
        address p = players[who % players.length];
        uint256 bal = vault.balanceOf(p);
        if (bal < vault.minStake()) return;
        stake = bound(stake, vault.minStake(), bal);
        multBps = uint32(bound(multBps, 11_000, 990_000));
        uint256 payout = (stake * multBps) / 10_000;
        if (payout > vault.maxPayout() || payout - stake > vault.bankroll()) return;

        address sk = makeAddr(string(abi.encodePacked("sk", vm.toString(who % players.length))));
        vm.prank(p);
        vault.setSession(sk, uint64(block.timestamp + 1 days), uint128(stake));

        TapVault.Quote memory q = TapVault.Quote({
            player: p,
            assetId: keccak256("BTC-USD"),
            windowStart: uint64(block.timestamp + 5),
            windowLength: 5,
            priceLo: 1e8,
            priceHi: 2e8,
            stake: stake,
            multiplierBps: multBps,
            expiry: uint64(block.timestamp + 2),
            nonce: ++nonce
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, vault.hashQuote(q));
        vm.prank(sk);
        openIds.push(vault.placeBet(q, abi.encodePacked(r, s, v)));
    }

    function settle(uint256 idx, bool won) external {
        if (openIds.length == 0) return;
        idx %= openIds.length;
        uint256 id = openIds[idx];
        (, uint64 windowEnd,,,,) = vault.bets(id);
        if (block.timestamp < windowEnd) vm.warp(windowEnd);
        if (block.timestamp >= vault.reclaimableAt(id)) return;
        vm.prank(resolver);
        vault.settleBet(id, won);
        _removeOpen(idx);
    }

    function reclaim(uint256 idx) external {
        if (openIds.length == 0) return;
        idx %= openIds.length;
        uint256 id = openIds[idx];
        (address p,,,,,) = vault.bets(id);
        uint256 at = vault.reclaimableAt(id);
        if (block.timestamp < at) vm.warp(at);
        vm.prank(p);
        vault.reclaimStake(id);
        _removeOpen(idx);
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 1 hours));
    }

    function _removeOpen(uint256 idx) internal {
        openIds[idx] = openIds[openIds.length - 1];
        openIds.pop();
    }
}

contract TapVaultInvariantTest is Test {
    TapVault internal vault;
    MockUSDC internal usdc;
    TapVaultHandler internal handler;

    function setUp() public {
        vm.warp(1_750_000_000);
        (address signer, uint256 signerKey) = makeAddrAndKey("quoteSigner");
        address resolver = makeAddr("resolver");
        usdc = new MockUSDC();
        vault = new TapVault(IERC20(address(usdc)), address(this), 0, signer, resolver);
        usdc.mint(address(this), 50_000e6);
        usdc.approve(address(vault), type(uint256).max);
        vault.fundBankroll(50_000e6);

        handler = new TapVaultHandler(vault, usdc, resolver, signerKey);
        targetContract(address(handler));
    }

    /// Every token the vault holds is owed to exactly one bucket.
    function invariant_accountingMatchesTokenBalance() public view {
        assertEq(
            usdc.balanceOf(address(vault)), vault.totalPlayerBalance() + vault.bankroll() + vault.totalOpenPayout()
        );
    }

    function invariant_totalPlayerBalanceIsSumOfBalances() public view {
        uint256 sum;
        for (uint256 i; i < handler.playerCount(); ++i) {
            sum += vault.balanceOf(handler.players(i));
        }
        assertEq(sum, vault.totalPlayerBalance());
    }
}
