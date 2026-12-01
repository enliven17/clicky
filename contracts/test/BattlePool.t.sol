// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {BattlePool} from "../src/BattlePool.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract BattlePoolTest is Test {
    BattlePool internal pool;
    MockUSDC internal usdc;

    address internal admin = makeAddr("admin");
    address internal resolver = makeAddr("resolver");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");

    uint128 internal constant FEE = 5e6;
    uint64 internal start;
    uint64 internal end;

    function setUp() public {
        vm.warp(1_750_000_000);
        usdc = new MockUSDC();
        pool = new BattlePool(IERC20(address(usdc)), admin, 0, resolver);
        address[3] memory ps = [alice, bob, carol];
        for (uint256 i; i < ps.length; ++i) {
            usdc.mint(ps[i], 100e6);
            vm.prank(ps[i]);
            usdc.approve(address(pool), type(uint256).max);
        }
        start = uint64(block.timestamp + 60);
        end = start + 180; // 3-minute round
    }

    function _create(uint16 maxPlayers) internal returns (uint256 id) {
        vm.prank(admin);
        id = pool.createBattle(FEE, start, end, maxPlayers, 500); // 5% rake
    }

    function _join(uint256 id, address p) internal {
        vm.prank(p);
        pool.join(id);
    }

    function test_fullRound_winnerClaimsPotMinusRake() public {
        uint256 id = _create(4);
        _join(id, alice);
        _join(id, bob);
        _join(id, carol);
        assertEq(usdc.balanceOf(address(pool)), 15e6);

        vm.warp(end);
        vm.prank(resolver);
        pool.settle(id, bob);
        assertEq(pool.claimable(bob), 14.25e6);
        assertEq(pool.accruedRake(), 0.75e6);

        vm.prank(bob);
        pool.claim(bob);
        assertEq(usdc.balanceOf(bob), 100e6 - FEE + 14.25e6);

        vm.prank(admin);
        pool.withdrawRake(admin);
        assertEq(usdc.balanceOf(address(pool)), 0);
    }

    function test_join_guards() public {
        uint256 id = _create(2);
        _join(id, alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.AlreadyJoined.selector, id, alice));
        pool.join(id);
        _join(id, bob);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleFull.selector, id));
        pool.join(id);

        uint256 id2 = _create(4);
        vm.warp(start);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleStarted.selector, id2));
        pool.join(id2);
    }

    function test_settle_guards() public {
        uint256 id = _create(4);
        _join(id, alice);
        _join(id, bob);

        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleNotEnded.selector, id));
        pool.settle(id, alice);

        vm.warp(end);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotParticipant.selector, id, carol));
        pool.settle(id, carol);

        bytes32 role = pool.RESOLVER_ROLE();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, alice, role));
        pool.settle(id, alice);

        vm.prank(resolver);
        pool.settle(id, alice);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleNotOpen.selector, id));
        pool.settle(id, bob);
    }

    function test_cancel_refundsEachEntrantOnce() public {
        uint256 id = _create(4);
        _join(id, alice);
        _join(id, bob);
        vm.prank(admin);
        pool.cancel(id);

        vm.prank(alice);
        pool.refund(id);
        assertEq(usdc.balanceOf(alice), 100e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotParticipant.selector, id, alice));
        pool.refund(id);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotParticipant.selector, id, carol));
        pool.refund(id);
    }

    function test_refund_afterResolverTimeout() public {
        uint256 id = _create(4);
        _join(id, alice);
        _join(id, bob);

        vm.warp(end + pool.SETTLE_TIMEOUT() - 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotRefundable.selector, id));
        pool.refund(id);

        vm.warp(end + pool.SETTLE_TIMEOUT());
        vm.prank(alice);
        pool.refund(id);
        vm.prank(bob);
        pool.refund(id);
        assertEq(usdc.balanceOf(address(pool)), 0);

        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleNotOpen.selector, id));
        pool.settle(id, alice);
    }

    function test_refund_notAfterSettlement() public {
        uint256 id = _create(4);
        _join(id, alice);
        _join(id, bob);
        vm.warp(end);
        vm.prank(resolver);
        pool.settle(id, alice);
        vm.warp(end + 2 days);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotRefundable.selector, id));
        pool.refund(id);
    }

    function test_settle_justBeforeTimeout() public {
        uint256 id = _create(2);
        _join(id, alice);
        _join(id, bob);
        vm.warp(uint256(end) + pool.SETTLE_TIMEOUT() - 1);
        vm.prank(resolver);
        pool.settle(id, alice);
        assertEq(pool.claimable(alice), 9.5e6);
    }

    function testFuzz_settle_cannotPreemptTimeoutRefund(uint256 delay) public {
        uint256 id = _create(2);
        _join(id, alice);
        _join(id, bob);
        uint256 deadline = uint256(end) + pool.SETTLE_TIMEOUT();
        vm.warp(deadline + bound(delay, 0, 7 days));
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSignature("SettlementExpired(uint256,uint256)", id, deadline));
        pool.settle(id, alice);

        vm.prank(alice);
        pool.refund(id);
        vm.prank(bob);
        pool.refund(id);
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(usdc.balanceOf(bob), 100e6);
        assertEq(pool.accruedRake(), 0);
        assertEq(usdc.balanceOf(address(pool)), 0);
    }

    function test_underfilledBattle_refundsAtStartWithoutOperator() public {
        uint256 id = _create(2);
        _join(id, alice);
        vm.warp(start - 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.NotRefundable.selector, id));
        pool.refund(id);

        vm.warp(start);
        vm.prank(alice);
        pool.refund(id);
        assertEq(usdc.balanceOf(alice), 100e6);
        assertEq(usdc.balanceOf(address(pool)), 0);
    }

    function test_underfilledBattle_cannotChargeRake() public {
        uint256 id = _create(2);
        _join(id, alice);
        vm.warp(end);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSignature("NotEnoughPlayers(uint256)", id));
        pool.settle(id, alice);
        assertEq(pool.claimable(alice), 0);
        assertEq(pool.accruedRake(), 0);
    }

    function test_createBattle_rejectsPotOverflow() public {
        vm.prank(admin);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(type(uint128).max / 2 + 1, start, end, 2, 500);
    }

    function test_createBattle_largestSafeFeeAllowsFullBattle() public {
        uint128 fee = type(uint128).max / 2;
        vm.prank(admin);
        uint256 id = pool.createBattle(fee, start, end, 2, 500);
        usdc.mint(alice, fee);
        usdc.mint(bob, fee);
        _join(id, alice);
        _join(id, bob);
        vm.warp(end);
        vm.prank(resolver);
        pool.settle(id, alice);
        vm.prank(alice);
        pool.claim(alice);
        vm.prank(admin);
        pool.withdrawRake(admin);
        assertEq(usdc.balanceOf(address(pool)), 0);
    }

    function test_createBattle_validation() public {
        vm.startPrank(admin);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(0, start, end, 4, 500);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(FEE, uint64(block.timestamp), end, 4, 500);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(FEE, start, start, 4, 500);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(FEE, start, end, 65, 500);
        vm.expectRevert(BattlePool.InvalidBattleParams.selector);
        pool.createBattle(FEE, start, end, 4, 1_001);
        vm.stopPrank();
    }

    function test_guardBranches() public {
        vm.expectRevert(BattlePool.ZeroAddress.selector);
        new BattlePool(IERC20(address(usdc)), admin, 0, address(0));

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleNotOpen.selector, 99));
        pool.join(99);

        uint256 id = _create(4);
        _join(id, alice);
        vm.startPrank(admin);
        pool.cancel(id);
        vm.expectRevert(abi.encodeWithSelector(BattlePool.BattleNotOpen.selector, id));
        pool.cancel(id);
        vm.expectRevert(BattlePool.ZeroAddress.selector);
        pool.withdrawRake(address(0));
        vm.expectRevert(BattlePool.NothingToClaim.selector);
        pool.withdrawRake(admin);
        vm.stopPrank();

        vm.prank(alice);
        vm.expectRevert(BattlePool.ZeroAddress.selector);
        pool.claim(address(0));
    }

    function test_pause_blocksJoin() public {
        uint256 id = _create(4);
        vm.prank(admin);
        pool.pause();
        vm.prank(alice);
        vm.expectRevert();
        pool.join(id);
        vm.prank(admin);
        pool.unpause();
        _join(id, alice);
    }

    function test_claim_nothingReverts() public {
        vm.prank(alice);
        vm.expectRevert(BattlePool.NothingToClaim.selector);
        pool.claim(alice);
    }
}
