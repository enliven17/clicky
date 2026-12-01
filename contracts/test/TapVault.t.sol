// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {TapVault} from "../src/TapVault.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract TapVaultTest is Test {
    TapVault internal vault;
    MockUSDC internal usdc;

    address internal admin = makeAddr("admin");
    address internal resolver = makeAddr("resolver");
    address internal player = makeAddr("player");
    address internal other = makeAddr("other");
    address internal signer;
    uint256 internal signerKey;

    bytes32 internal constant BTC = keccak256("BTC-USD");
    uint256 internal constant HOUSE_FUNDS = 100_000e6;
    uint256 internal constant PLAYER_FUNDS = 1_000e6;

    function setUp() public {
        vm.warp(1_750_000_000);
        (signer, signerKey) = makeAddrAndKey("quoteSigner");
        usdc = new MockUSDC();
        vault = new TapVault(IERC20(address(usdc)), admin, 0, signer, resolver);

        usdc.mint(admin, HOUSE_FUNDS);
        vm.startPrank(admin);
        usdc.approve(address(vault), type(uint256).max);
        vault.fundBankroll(HOUSE_FUNDS);
        vm.stopPrank();

        usdc.mint(player, PLAYER_FUNDS);
        vm.startPrank(player);
        usdc.approve(address(vault), type(uint256).max);
        vault.deposit(PLAYER_FUNDS);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ helpers

    function _quote(uint256 stake, uint32 multBps, uint256 nonce) internal view returns (TapVault.Quote memory q) {
        q = TapVault.Quote({
            player: player,
            assetId: BTC,
            windowStart: uint64(block.timestamp + 10),
            windowLength: 5,
            priceLo: 100_000e8,
            priceHi: 100_050e8,
            stake: stake,
            multiplierBps: multBps,
            expiry: uint64(block.timestamp + 3),
            nonce: nonce
        });
    }

    function _sign(TapVault.Quote memory q, uint256 key) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, vault.hashQuote(q));
        return abi.encodePacked(r, s, v);
    }

    function _place(TapVault.Quote memory q) internal returns (uint256 id) {
        bytes memory sig = _sign(q, signerKey);
        vm.prank(q.player);
        id = vault.placeBet(q, sig);
    }

    function _assertSolvent() internal view {
        assertEq(
            usdc.balanceOf(address(vault)),
            vault.totalPlayerBalance() + vault.bankroll() + vault.totalOpenPayout(),
            "accounting"
        );
    }

    // ------------------------------------------------------------ EIP-712 parity

    /// Locks the typed-data layout the backend signer must reproduce.
    function test_hashQuote_matchesManualEip712() public view {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("OneMoreTap"),
                keccak256("1"),
                block.chainid,
                address(vault)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                vault.QUOTE_TYPEHASH(),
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
        assertEq(vault.domainSeparator(), domain);
        assertEq(vault.hashQuote(q), keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
    }

    // ------------------------------------------------------------ deposit / withdraw

    function test_deposit_creditsBalance() public view {
        assertEq(vault.balanceOf(player), PLAYER_FUNDS);
        assertEq(vault.totalPlayerBalance(), PLAYER_FUNDS);
        assertEq(usdc.balanceOf(player), 0);
        _assertSolvent();
    }

    function test_deposit_zeroReverts() public {
        vm.prank(player);
        vm.expectRevert(TapVault.ZeroAmount.selector);
        vault.deposit(0);
    }

    function test_withdraw_toOtherAddress() public {
        vm.expectEmit(address(vault));
        emit TapVault.Withdrawn(player, other, 400e6);
        vm.prank(player);
        vault.withdraw(400e6, other);
        assertEq(vault.balanceOf(player), 600e6);
        assertEq(usdc.balanceOf(other), 400e6);
        _assertSolvent();
    }

    function test_withdraw_moreThanBalanceReverts() public {
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.InsufficientBalance.selector, PLAYER_FUNDS, PLAYER_FUNDS + 1));
        vault.withdraw(PLAYER_FUNDS + 1, player);
    }

    function test_withdraw_zeroAddressReverts() public {
        vm.prank(player);
        vm.expectRevert(TapVault.ZeroAddress.selector);
        vault.withdraw(1, address(0));
    }

    // ------------------------------------------------------------ placeBet

    function test_placeBet_valid() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1); // 2.5x => payout 25 USDC
        bytes memory sig = _sign(q, signerKey);

        vm.expectEmit(address(vault));
        emit TapVault.BetPlaced(1, player, BTC, q, 25e6);
        vm.prank(player);
        uint256 id = vault.placeBet(q, sig);

        assertEq(id, 1);
        assertEq(vault.nextBetId(), 2);
        assertEq(vault.balanceOf(player), PLAYER_FUNDS - 10e6);
        assertEq(vault.bankroll(), HOUSE_FUNDS - 15e6);
        assertEq(vault.totalOpenPayout(), 25e6);
        assertTrue(vault.nonceUsed(player, 1));

        (address p, uint64 windowEnd, TapVault.Status st, uint24 timeout, uint128 stake, uint128 payout) =
            vault.bets(id);
        assertEq(p, player);
        assertEq(windowEnd, q.windowStart + 5);
        assertEq(uint8(st), uint8(TapVault.Status.Open));
        assertEq(timeout, 1 hours);
        assertEq(stake, 10e6);
        assertEq(payout, 25e6);
        _assertSolvent();
    }

    function test_placeBet_payoutRoundsDown() public {
        uint256 id = _place(_quote(333_333, 11_111, 1)); // 0.333333 * 1.1111 = 0.37036629...
        (,,,,, uint128 payout) = vault.bets(id);
        assertEq(payout, 370_366); // exact value 370_366.2963, floored
    }

    function test_placeBet_badSignatureReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        (, uint256 wrongKey) = makeAddrAndKey("attacker");
        bytes memory sig = _sign(q, wrongKey);
        vm.prank(player);
        vm.expectRevert(TapVault.InvalidSignature.selector);
        vault.placeBet(q, sig);
    }

    function test_placeBet_tamperedQuoteReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        bytes memory sig = _sign(q, signerKey);
        q.multiplierBps = 500_000; // player bumps multiplier after signing
        vm.prank(player);
        vm.expectRevert(TapVault.InvalidSignature.selector);
        vault.placeBet(q, sig);
    }

    function test_placeBet_malformedSignatureReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        vm.prank(player);
        vm.expectRevert(); // ECDSAInvalidSignatureLength
        vault.placeBet(q, hex"1234");
    }

    function test_placeBet_expiredQuoteReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        bytes memory sig = _sign(q, signerKey);
        vm.warp(q.expiry + 1);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.QuoteExpired.selector, q.expiry, block.timestamp));
        vault.placeBet(q, sig);
    }

    function test_placeBet_windowAlreadyStartedReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        q.windowStart = uint64(block.timestamp); // starts now
        bytes memory sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.WindowAlreadyStarted.selector, q.windowStart, block.timestamp));
        vault.placeBet(q, sig);
    }

    function test_placeBet_insufficientBankrollReverts() public {
        vm.prank(admin);
        vault.withdrawBankroll(HOUSE_FUNDS - 1e6, admin); // leave 1 USDC
        TapVault.Quote memory q = _quote(10e6, 25_000, 1); // needs 15 USDC reserve
        bytes memory sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.InsufficientBankroll.selector, 1e6, 15e6));
        vault.placeBet(q, sig);
    }

    function test_placeBet_insufficientBalanceReverts() public {
        TapVault.Quote memory q = _quote(PLAYER_FUNDS + 1, 11_000, 1);
        bytes memory sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.InsufficientBalance.selector, PLAYER_FUNDS, PLAYER_FUNDS + 1));
        vault.placeBet(q, sig);
    }

    function test_placeBet_nonceReplayReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 7);
        bytes memory sig = _sign(q, signerKey);
        vm.startPrank(player);
        vault.placeBet(q, sig);
        vm.expectRevert(abi.encodeWithSelector(TapVault.NonceAlreadyUsed.selector, player, 7));
        vault.placeBet(q, sig);
        vm.stopPrank();
    }

    function test_placeBet_otherCallerReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        bytes memory sig = _sign(q, signerKey);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(TapVault.NotQuotePlayer.selector, other, player));
        vault.placeBet(q, sig);
    }

    function test_placeBet_limitsEnforced() public {
        TapVault.Quote memory q = _quote(10e6, 10_000, 1); // 1.0x below 1.1x floor
        bytes memory sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.MultiplierOutOfRange.selector, uint32(10_000)));
        vault.placeBet(q, sig);

        q = _quote(10e6, 990_001, 2);
        sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.MultiplierOutOfRange.selector, uint32(990_001)));
        vault.placeBet(q, sig);

        q = _quote(1, 25_000, 3); // below 0.1 USDC
        sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.StakeOutOfRange.selector, uint256(1)));
        vault.placeBet(q, sig);

        q = _quote(500e6, 990_000, 4); // payout 49,500 > 10,000 cap
        sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.PayoutTooLarge.selector, 49_500e6, 10_000e6));
        vault.placeBet(q, sig);
    }

    function test_placeBet_invalidBandAndWindowRevert() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        (q.priceLo, q.priceHi) = (q.priceHi, q.priceLo);
        bytes memory sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(TapVault.InvalidBand.selector);
        vault.placeBet(q, sig);

        q = _quote(10e6, 25_000, 2);
        q.windowLength = 0;
        sig = _sign(q, signerKey);
        vm.prank(player);
        vm.expectRevert(TapVault.InvalidWindow.selector);
        vault.placeBet(q, sig);
    }

    function test_placeBet_revokedSignerReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        bytes memory sig = _sign(q, signerKey);
        bytes32 signerRole = vault.QUOTE_SIGNER_ROLE();
        vm.prank(admin);
        vault.revokeRole(signerRole, signer);
        vm.prank(player);
        vm.expectRevert(TapVault.InvalidSignature.selector);
        vault.placeBet(q, sig);
    }

    // ------------------------------------------------------------ settlement

    function test_settle_winPaysStakeTimesMultiplier() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(block.timestamp + 15); // window [now+10, now+15) closed
        vm.expectEmit(address(vault));
        emit TapVault.BetSettled(id, player, true, 25e6);
        vm.prank(resolver);
        vault.settleBet(id, true);

        assertEq(vault.balanceOf(player), PLAYER_FUNDS - 10e6 + 25e6);
        assertEq(vault.bankroll(), HOUSE_FUNDS - 15e6);
        assertEq(vault.totalOpenPayout(), 0);
        (,, TapVault.Status st,,,) = vault.bets(id);
        assertEq(uint8(st), uint8(TapVault.Status.Won));
        _assertSolvent();

        vm.prank(player);
        vault.withdraw(PLAYER_FUNDS + 15e6, player);
        assertEq(usdc.balanceOf(player), PLAYER_FUNDS + 15e6);
    }

    function test_settle_lossReleasesReservation() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(block.timestamp + 15);
        vm.prank(resolver);
        vault.settleBet(id, false);

        assertEq(vault.balanceOf(player), PLAYER_FUNDS - 10e6);
        assertEq(vault.bankroll(), HOUSE_FUNDS + 10e6);
        assertEq(vault.totalOpenPayout(), 0);
        (,, TapVault.Status st,,,) = vault.bets(id);
        assertEq(uint8(st), uint8(TapVault.Status.Lost));
        _assertSolvent();
    }

    function test_settle_twiceReverts() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(block.timestamp + 15);
        vm.startPrank(resolver);
        vault.settleBet(id, true);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, id));
        vault.settleBet(id, true);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, id));
        vault.settleBet(id, false);
        vm.stopPrank();
    }

    function test_settle_beforeWindowEndReverts() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        uint256 id = _place(q);
        vm.warp(q.windowStart + q.windowLength - 1);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(TapVault.WindowNotEnded.selector, id, q.windowStart + q.windowLength));
        vault.settleBet(id, true);
    }

    function test_settle_onlyResolver() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(block.timestamp + 15);
        bytes32 role = vault.RESOLVER_ROLE();
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, player, role));
        vault.settleBet(id, true);
    }

    function test_settle_unknownBetReverts() public {
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, 42));
        vault.settleBet(42, true);
    }

    function test_settleBets_batch() public {
        uint256 a = _place(_quote(10e6, 25_000, 1));
        uint256 b = _place(_quote(20e6, 15_000, 2));
        vm.warp(block.timestamp + 15);
        uint256[] memory ids = new uint256[](2);
        bool[] memory won = new bool[](2);
        (ids[0], ids[1]) = (a, b);
        (won[0], won[1]) = (true, false);
        vm.prank(resolver);
        vault.settleBets(ids, won);
        assertEq(vault.balanceOf(player), PLAYER_FUNDS - 30e6 + 25e6);
        assertEq(vault.bankroll(), HOUSE_FUNDS - 15e6 + 20e6);
        _assertSolvent();

        vm.prank(resolver);
        vm.expectRevert(TapVault.LengthMismatch.selector);
        vault.settleBets(ids, new bool[](1));
    }

    // ------------------------------------------------------------ timeout reclaim

    function test_settle_justBeforeTimeout() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(vault.reclaimableAt(id) - 1);
        vm.prank(resolver);
        vault.settleBet(id, true);
        assertEq(vault.balanceOf(player), PLAYER_FUNDS + 15e6);
        _assertSolvent();
    }

    function testFuzz_settle_cannotPreemptExpiredReclaim(uint256 delay, bool won) public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        uint256 deadline = vault.reclaimableAt(id);
        vm.warp(deadline + bound(delay, 0, 7 days));
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSignature("SettlementExpired(uint256,uint256)", id, deadline));
        vault.settleBet(id, won);

        vm.prank(player);
        vault.reclaimStake(id);
        assertEq(vault.balanceOf(player), PLAYER_FUNDS);
        assertEq(vault.bankroll(), HOUSE_FUNDS);
        _assertSolvent();
    }

    function test_settleBets_expiredBetRevertsWholeBatch() public {
        uint256 expired = _place(_quote(10e6, 25_000, 1));
        TapVault.Quote memory later = _quote(20e6, 15_000, 2);
        later.windowStart += 60;
        uint256 valid = _place(later);
        uint256 deadline = vault.reclaimableAt(expired);
        vm.warp(deadline);

        uint256[] memory ids = new uint256[](2);
        bool[] memory won = new bool[](2);
        (ids[0], ids[1]) = (valid, expired);
        (won[0], won[1]) = (true, false);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSignature("SettlementExpired(uint256,uint256)", expired, deadline));
        vault.settleBets(ids, won);

        (,, TapVault.Status status,,,) = vault.bets(valid);
        assertEq(uint8(status), uint8(TapVault.Status.Open));
        _assertSolvent();
    }

    function test_reclaim_afterTimeout() public {
        TapVault.Quote memory q = _quote(10e6, 25_000, 1);
        uint256 id = _place(q);
        uint256 at = vault.reclaimableAt(id);
        assertEq(at, q.windowStart + q.windowLength + 1 hours);

        vm.warp(at - 1);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.SettleTimeoutNotReached.selector, id, at));
        vault.reclaimStake(id);

        vm.warp(at);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(TapVault.NotBetPlayer.selector, id));
        vault.reclaimStake(id);

        vm.expectEmit(address(vault));
        emit TapVault.BetRefunded(id, player, 10e6);
        vm.prank(player);
        vault.reclaimStake(id);

        assertEq(vault.balanceOf(player), PLAYER_FUNDS);
        assertEq(vault.bankroll(), HOUSE_FUNDS);
        assertEq(vault.totalOpenPayout(), 0);
        _assertSolvent();

        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, id));
        vault.settleBet(id, true);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, id));
        vault.reclaimStake(id);
    }

    function test_reclaim_afterSettlementReverts() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.warp(block.timestamp + 15);
        vm.prank(resolver);
        vault.settleBet(id, false);
        vm.warp(block.timestamp + 2 days);
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(TapVault.BetNotOpen.selector, id));
        vault.reclaimStake(id);
    }

    function test_reclaim_timeoutIsSnapshotted() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        uint256 at = vault.reclaimableAt(id);
        vm.prank(admin);
        vault.setLimits(1e5, 10_000e6, 11_000, 990_000, 7 days);
        assertEq(vault.reclaimableAt(id), at);
        vm.warp(at);
        vm.prank(player);
        vault.reclaimStake(id);
    }

    // ------------------------------------------------------------ pause

    function test_pause_blocksDepositAndBets_notExits() public {
        uint256 id = _place(_quote(10e6, 25_000, 1));
        vm.prank(admin);
        vault.pause();

        TapVault.Quote memory q = _quote(10e6, 25_000, 2);
        bytes memory sig = _sign(q, signerKey);
        vm.startPrank(player);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vault.placeBet(q, sig);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vault.deposit(1e6);
        vault.withdraw(1e6, player); // exits stay open
        vm.stopPrank();

        vm.warp(block.timestamp + 15);
        vm.prank(resolver);
        vault.settleBet(id, true); // settlement stays open
        _assertSolvent();

        vm.prank(admin);
        vault.unpause();
        q = _quote(10e6, 25_000, 3);
        _place(q);
    }

    function test_pause_onlyPauser() public {
        bytes32 role = vault.PAUSER_ROLE();
        vm.prank(player);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, player, role));
        vault.pause();
    }

    // ------------------------------------------------------------ house / admin

    function test_withdrawBankroll_cannotTouchReservation() public {
        _place(_quote(10e6, 25_000, 1)); // reserves 15
        uint256 free = vault.bankroll();
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(TapVault.InsufficientBankroll.selector, free, free + 1));
        vault.withdrawBankroll(free + 1, admin);
        vm.prank(admin);
        vault.withdrawBankroll(free, admin);
        assertEq(vault.bankroll(), 0);
        _assertSolvent();
    }

    function test_houseFunctions_onlyAdmin() public {
        vm.startPrank(player);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, player, bytes32(0))
        );
        vault.fundBankroll(1e6);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, player, bytes32(0))
        );
        vault.withdrawBankroll(1e6, player);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, player, bytes32(0))
        );
        vault.setLimits(1, 1, 10_000, 10_000, 1 hours);
        vm.stopPrank();
    }

    function test_setLimits_validation() public {
        vm.startPrank(admin);
        vm.expectRevert(TapVault.InvalidLimits.selector);
        vault.setLimits(0, 1e6, 11_000, 990_000, 1 hours); // zero min stake
        vm.expectRevert(TapVault.InvalidLimits.selector);
        vault.setLimits(1, 1e6, 9_999, 990_000, 1 hours); // multiplier below 1x
        vm.expectRevert(TapVault.InvalidLimits.selector);
        vault.setLimits(1, 1e6, 11_000, 990_000, 59 minutes);
        vm.expectRevert(TapVault.InvalidLimits.selector);
        vault.setLimits(1, 1e6, 11_000, 990_000, 7 days + 1);
        vm.stopPrank();
    }

    function test_constructor_zeroAddressReverts() public {
        vm.expectRevert(TapVault.ZeroAddress.selector);
        new TapVault(IERC20(address(usdc)), admin, 0, address(0), resolver);
    }

    function test_guardBranches() public {
        vm.prank(player);
        vm.expectRevert(TapVault.ZeroAmount.selector);
        vault.withdraw(0, player);

        vm.startPrank(admin);
        vm.expectRevert(TapVault.ZeroAmount.selector);
        vault.fundBankroll(0);
        vm.expectRevert(TapVault.ZeroAmount.selector);
        vault.withdrawBankroll(0, admin);
        vm.expectRevert(TapVault.ZeroAddress.selector);
        vault.withdrawBankroll(1, address(0));
        vm.stopPrank();

        vm.prank(resolver);
        vm.expectRevert(TapVault.BatchTooLarge.selector);
        vault.settleBets(new uint256[](101), new bool[](101));
    }

    // ------------------------------------------------------------ session keys

    function test_session_placeBet_succeeds() public {
        address sessionKey = makeAddr("sessionKey");
        uint64 expiry = uint64(block.timestamp + 1 days);
        uint128 maxStake = 50e6;

        vm.expectEmit(address(vault));
        emit TapVault.SessionUpdated(player, sessionKey, expiry, maxStake);
        vm.prank(player);
        vault.setSession(sessionKey, expiry, maxStake);

        (address k, uint64 exp, uint128 maxS) = vault.sessions(player);
        assertEq(k, sessionKey);
        assertEq(exp, expiry);
        assertEq(maxS, maxStake);

        TapVault.Quote memory q = _quote(10e6, 25_000, 99);
        bytes memory sig = _sign(q, signerKey);

        vm.expectEmit(address(vault));
        emit TapVault.BetPlaced(1, player, BTC, q, 25e6);
        vm.prank(sessionKey);
        uint256 id = vault.placeBet(q, sig);

        assertEq(id, 1);
        assertEq(vault.balanceOf(player), PLAYER_FUNDS - 10e6);
        assertEq(vault.bankroll(), HOUSE_FUNDS - 15e6);
        (address p,,,,,) = vault.bets(id);
        assertEq(p, player);
        _assertSolvent();
    }

    function test_session_expiredReverts() public {
        address sessionKey = makeAddr("sessionKey");
        uint64 expiry = uint64(block.timestamp + 60);
        vm.prank(player);
        vault.setSession(sessionKey, expiry, 50e6);

        vm.warp(expiry + 1);
        TapVault.Quote memory q = _quote(10e6, 25_000, 100);
        bytes memory sig = _sign(q, signerKey);

        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(TapVault.SessionExpired.selector, expiry, block.timestamp));
        vault.placeBet(q, sig);
    }

    function test_session_stakeExceededReverts() public {
        address sessionKey = makeAddr("sessionKey");
        vm.prank(player);
        vault.setSession(sessionKey, uint64(block.timestamp + 1 hours), 10e6);

        TapVault.Quote memory q = _quote(10e6 + 1, 25_000, 101);
        bytes memory sig = _sign(q, signerKey);

        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(TapVault.SessionStakeExceeded.selector, 10e6 + 1, uint128(10e6)));
        vault.placeBet(q, sig);
    }

    function test_session_revokeBlocksFutureBets() public {
        address sessionKey = makeAddr("sessionKey");
        vm.startPrank(player);
        vault.setSession(sessionKey, uint64(block.timestamp + 1 hours), 50e6);
        vm.expectEmit(address(vault));
        emit TapVault.SessionUpdated(player, address(0), 0, 0);
        vault.revokeSession();
        vm.stopPrank();

        TapVault.Quote memory q = _quote(10e6, 25_000, 102);
        bytes memory sig = _sign(q, signerKey);
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(TapVault.NotQuotePlayer.selector, sessionKey, player));
        vault.placeBet(q, sig);
    }

    function test_session_cannotWithdrawOrReclaim() public {
        address sessionKey = makeAddr("sessionKey");
        vm.prank(player);
        vault.setSession(sessionKey, uint64(block.timestamp + 2 hours), 50e6);

        TapVault.Quote memory q = _quote(10e6, 25_000, 103);
        bytes memory sig = _sign(q, signerKey);
        vm.prank(sessionKey);
        uint256 id = vault.placeBet(q, sig);

        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(TapVault.InsufficientBalance.selector, 0, 1e6));
        vault.withdraw(1e6, sessionKey);

        vm.warp(vault.reclaimableAt(id));
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(TapVault.NotBetPlayer.selector, id));
        vault.reclaimStake(id);
    }

    function test_session_setInvalidReverts() public {
        address sessionKey = makeAddr("sessionKey");
        vm.startPrank(player);
        vm.expectRevert(TapVault.InvalidSession.selector);
        vault.setSession(sessionKey, uint64(block.timestamp), 50e6); // expiry not in future
        vm.expectRevert(TapVault.InvalidSession.selector);
        vault.setSession(sessionKey, uint64(block.timestamp + 1 hours), 1); // below minStake
        vm.expectRevert(TapVault.InvalidSession.selector);
        vault.setSession(player, uint64(block.timestamp + 1 hours), 50e6); // self-delegation
        vm.stopPrank();
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_betLifecycle_conservesFunds(uint256 stake, uint32 multBps, bool won, bool timeout) public {
        stake = bound(stake, vault.minStake(), PLAYER_FUNDS);
        multBps = uint32(bound(multBps, 11_000, 990_000));
        vm.assume((stake * multBps) / 10_000 <= vault.maxPayout());

        uint256 vaultBefore = usdc.balanceOf(address(vault));
        uint256 id = _place(_quote(stake, multBps, 1));
        _assertSolvent();

        uint256 payout = (stake * multBps) / 10_000;
        if (timeout) {
            vm.warp(vault.reclaimableAt(id));
            vm.prank(player);
            vault.reclaimStake(id);
            assertEq(vault.balanceOf(player), PLAYER_FUNDS);
            assertEq(vault.bankroll(), HOUSE_FUNDS);
        } else {
            vm.warp(block.timestamp + 15);
            vm.prank(resolver);
            vault.settleBet(id, won);
            assertEq(vault.balanceOf(player), won ? PLAYER_FUNDS - stake + payout : PLAYER_FUNDS - stake);
            assertEq(vault.bankroll(), won ? HOUSE_FUNDS - (payout - stake) : HOUSE_FUNDS + stake);
        }
        assertEq(vault.totalOpenPayout(), 0);
        assertEq(usdc.balanceOf(address(vault)), vaultBefore); // no tokens moved by betting
        _assertSolvent();
    }
}
