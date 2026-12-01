// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TapVault} from "../src/TapVault.sol";

/// @notice Deploys TapVault. Env: PRIVATE_KEY, USDC_ADDRESS, QUOTE_SIGNER, RESOLVER,
///         optional ADMIN (defaults to deployer) and ADMIN_DELAY (seconds, default 0).
contract Deploy is Script {
    uint256 internal constant ARC_TESTNET = 5042002;

    function run() external returns (TapVault vault) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address usdc = vm.envAddress("USDC_ADDRESS");
        address quoteSigner = vm.envAddress("QUOTE_SIGNER");
        address resolver = vm.envAddress("RESOLVER");
        address admin = vm.envOr("ADMIN", deployer);
        uint48 adminDelay = uint48(vm.envOr("ADMIN_DELAY", uint256(0)));

        // Guard against pointing at the 18-decimal native view or a wrong token.
        require(IERC20Metadata(usdc).decimals() == 6, "USDC_ADDRESS must be the 6-decimal ERC-20 interface");
        if (block.chainid == ARC_TESTNET) {
            require(usdc == 0x3600000000000000000000000000000000000000, "unexpected USDC on Arc testnet");
        }

        vm.startBroadcast(pk);
        vault = new TapVault(IERC20(usdc), admin, adminDelay, quoteSigner, resolver);
        vm.stopBroadcast();

        console2.log("chainId     ", block.chainid);
        console2.log("TapVault    ", address(vault));
        console2.log("admin       ", admin);
        console2.log("quoteSigner ", quoteSigner);
        console2.log("resolver    ", resolver);
    }
}
