// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {TapVault} from "../src/TapVault.sol";
import {BattlePool} from "../src/BattlePool.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract DeployTest is Test {
    Deploy internal script;

    function setUp() public {
        vm.chainId(31337);
        MockUSDC usdc = new MockUSDC();
        script = new Deploy();
        vm.setEnv("PRIVATE_KEY", "1");
        vm.setEnv("USDC_ADDRESS", vm.toString(address(usdc)));
        vm.setEnv("QUOTE_SIGNER", vm.toString(makeAddr("signer")));
        vm.setEnv("RESOLVER", vm.toString(makeAddr("resolver")));
        vm.setEnv("ADMIN", vm.toString(makeAddr("admin")));
    }

    // Foundry environment variables are process-wide; keep both cases in one test
    // so parallel tests cannot overwrite ADMIN_DELAY between setEnv and run.
    function test_adminDelay_preservedAndOverflowRejected() public {
        vm.setEnv("ADMIN_DELAY", "172800");
        (TapVault vault, BattlePool pool) = script.run();
        assertEq(vault.defaultAdminDelay(), 2 days);
        assertEq(vault.defaultAdmin(), makeAddr("admin"));
        assertEq(pool.defaultAdminDelay(), 2 days);
        assertEq(pool.defaultAdmin(), makeAddr("admin"));
        assertEq(address(pool.usdc()), address(vault.usdc()));
        assertTrue(vault.hasRole(vault.QUOTE_SIGNER_ROLE(), makeAddr("signer")));
        assertTrue(vault.hasRole(vault.RESOLVER_ROLE(), makeAddr("resolver")));
        assertTrue(vault.hasRole(vault.PAUSER_ROLE(), makeAddr("admin")));
        assertTrue(pool.hasRole(pool.RESOLVER_ROLE(), makeAddr("resolver")));
        assertTrue(pool.hasRole(pool.OPERATOR_ROLE(), makeAddr("admin")));

        vm.setEnv("PRIVATE_KEY", "0");
        vm.setEnv("DEPLOYER_ADDRESS", vm.toString(vm.addr(1)));
        (TapVault externallySignedVault, BattlePool externallySignedPool) = script.run();
        assertEq(externallySignedVault.defaultAdmin(), makeAddr("admin"));
        assertEq(externallySignedPool.defaultAdmin(), makeAddr("admin"));
        assertNotEq(address(externallySignedVault), address(vault));
        assertNotEq(address(externallySignedPool), address(pool));

        vm.setEnv("DEPLOYER_ADDRESS", vm.toString(address(0)));
        vm.expectRevert("set PRIVATE_KEY or DEPLOYER_ADDRESS with a CLI signer");
        script.run();
        vm.setEnv("PRIVATE_KEY", "1");

        uint256 delay = uint256(type(uint48).max) + 1;
        vm.setEnv("ADMIN_DELAY", vm.toString(delay));
        vm.expectRevert(abi.encodeWithSelector(SafeCast.SafeCastOverflowedUintDowncast.selector, uint8(48), delay));
        script.run();
    }
}
