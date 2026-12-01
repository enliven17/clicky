// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {TapVault} from "../src/TapVault.sol";
import {BattlePool} from "../src/BattlePool.sol";

/// @notice Deploys TapVault and BattlePool. Env: PRIVATE_KEY (or DEPLOYER_ADDRESS with a CLI signer),
///         USDC_ADDRESS, QUOTE_SIGNER, RESOLVER,
///         optional ADMIN (defaults to deployer) and ADMIN_DELAY (seconds, default 0).
contract Deploy is Script {
    uint256 internal constant ARC_TESTNET = 5042002;

    function run() external returns (TapVault vault, BattlePool pool) {
        uint256 pk = vm.envOr("PRIVATE_KEY", uint256(0));
        address deployer = pk == 0 ? vm.envOr("DEPLOYER_ADDRESS", address(0)) : vm.addr(pk);
        require(deployer != address(0), "set PRIVATE_KEY or DEPLOYER_ADDRESS with a CLI signer");
        address usdc = vm.envAddress("USDC_ADDRESS");
        address quoteSigner = vm.envAddress("QUOTE_SIGNER");
        address resolver = vm.envAddress("RESOLVER");
        address admin = vm.envOr("ADMIN", deployer);
        uint48 adminDelay = SafeCast.toUint48(vm.envOr("ADMIN_DELAY", uint256(0)));

        // Guard against pointing at the 18-decimal native view or a wrong token.
        require(IERC20Metadata(usdc).decimals() == 6, "USDC_ADDRESS must be the 6-decimal ERC-20 interface");
        if (block.chainid == ARC_TESTNET) {
            require(usdc == 0x3600000000000000000000000000000000000000, "unexpected USDC on Arc testnet");
        }

        if (pk == 0) vm.startBroadcast(deployer);
        else vm.startBroadcast(pk);
        vault = new TapVault(IERC20(usdc), admin, adminDelay, quoteSigner, resolver);
        pool = new BattlePool(IERC20(usdc), admin, adminDelay, resolver);
        vm.stopBroadcast();

        console2.log("chainId     ", block.chainid);
        console2.log("TapVault    ", address(vault));
        console2.log("BattlePool  ", address(pool));
        console2.log("admin       ", admin);
        console2.log("quoteSigner ", quoteSigner);
        console2.log("resolver    ", resolver);
    }
}
