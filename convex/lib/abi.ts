import { defineChain } from "viem";

export const ARC_TESTNET_CHAIN_ID = 5042002;
export const ARC_TESTNET_RPC = "https://rpc.testnet.arc.io";
export const ARC_TESTNET_USDC = "0x3600000000000000000000000000000000000000" as const;

export const arcTestnet = defineChain({
  id: ARC_TESTNET_CHAIN_ID,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: {
    default: { http: [ARC_TESTNET_RPC] },
  },
  blockExplorers: {
    default: { name: "Arc Explorer", url: "https://explorer.testnet.arc.io" },
  },
  testnet: true,
});

export const QUOTE_TYPES = {
  Quote: [
    { name: "player", type: "address" },
    { name: "assetId", type: "bytes32" },
    { name: "windowStart", type: "uint64" },
    { name: "windowLength", type: "uint32" },
    { name: "priceLo", type: "int256" },
    { name: "priceHi", type: "int256" },
    { name: "stake", type: "uint256" },
    { name: "multiplierBps", type: "uint32" },
    { name: "expiry", type: "uint64" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

export const TAP_VAULT_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "player", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "bankroll",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "minStake",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "maxPayout",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "settleTimeout",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint24" }],
  },
  {
    type: "function",
    name: "sessions",
    stateMutability: "view",
    inputs: [{ name: "player", type: "address" }],
    outputs: [
      { name: "key", type: "address" },
      { name: "expiry", type: "uint64" },
      { name: "maxStakePerBet", type: "uint128" },
    ],
  },
  {
    type: "function",
    name: "bets",
    stateMutability: "view",
    inputs: [{ name: "betId", type: "uint256" }],
    outputs: [
      { name: "player", type: "address" },
      { name: "windowEnd", type: "uint64" },
      { name: "status", type: "uint8" },
      { name: "settleTimeout", type: "uint24" },
      { name: "stake", type: "uint128" },
      { name: "payout", type: "uint128" },
    ],
  },
  {
    type: "function",
    name: "reclaimableAt",
    stateMutability: "view",
    inputs: [{ name: "betId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "deposit",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "withdraw",
    stateMutability: "nonpayable",
    inputs: [
      { name: "amount", type: "uint256" },
      { name: "to", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "setSession",
    stateMutability: "nonpayable",
    inputs: [
      { name: "key", type: "address" },
      { name: "expiry", type: "uint64" },
      { name: "maxStakePerBet", type: "uint128" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeSession",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "placeBet",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "q",
        type: "tuple",
        components: [
          { name: "player", type: "address" },
          { name: "assetId", type: "bytes32" },
          { name: "windowStart", type: "uint64" },
          { name: "windowLength", type: "uint32" },
          { name: "priceLo", type: "int256" },
          { name: "priceHi", type: "int256" },
          { name: "stake", type: "uint256" },
          { name: "multiplierBps", type: "uint32" },
          { name: "expiry", type: "uint64" },
          { name: "nonce", type: "uint256" },
        ],
      },
      { name: "signature", type: "bytes" },
    ],
    outputs: [{ name: "betId", type: "uint256" }],
  },
  {
    type: "function",
    name: "settleBet",
    stateMutability: "nonpayable",
    inputs: [
      { name: "betId", type: "uint256" },
      { name: "won", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "reclaimStake",
    stateMutability: "nonpayable",
    inputs: [{ name: "betId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "event",
    name: "BetPlaced",
    inputs: [
      { indexed: true, name: "betId", type: "uint256" },
      { indexed: true, name: "player", type: "address" },
      { indexed: true, name: "assetId", type: "bytes32" },
      {
        indexed: false,
        name: "quote",
        type: "tuple",
        components: [
          { name: "player", type: "address" },
          { name: "assetId", type: "bytes32" },
          { name: "windowStart", type: "uint64" },
          { name: "windowLength", type: "uint32" },
          { name: "priceLo", type: "int256" },
          { name: "priceHi", type: "int256" },
          { name: "stake", type: "uint256" },
          { name: "multiplierBps", type: "uint32" },
          { name: "expiry", type: "uint64" },
          { name: "nonce", type: "uint256" },
        ],
      },
      { indexed: false, name: "payout", type: "uint256" },
    ],
  },
  {
    type: "event",
    name: "BetSettled",
    inputs: [
      { indexed: true, name: "betId", type: "uint256" },
      { indexed: true, name: "player", type: "address" },
      { indexed: false, name: "won", type: "bool" },
      { indexed: false, name: "paidOut", type: "uint256" },
    ],
  },
  {
    type: "event",
    name: "BetRefunded",
    inputs: [
      { indexed: true, name: "betId", type: "uint256" },
      { indexed: true, name: "player", type: "address" },
      { indexed: false, name: "stake", type: "uint256" },
    ],
  },
] as const;

export const BATTLE_POOL_ABI = [
  {
    type: "function",
    name: "OPERATOR_ROLE",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "hasRole",
    stateMutability: "view",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "nextBattleId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "battles",
    stateMutability: "view",
    inputs: [{ name: "battleId", type: "uint256" }],
    outputs: [
      { name: "entryFee", type: "uint128" },
      { name: "startTime", type: "uint64" },
      { name: "endTime", type: "uint64" },
      { name: "pot", type: "uint128" },
      { name: "maxPlayers", type: "uint16" },
      { name: "playerCount", type: "uint16" },
      { name: "rakeBps", type: "uint16" },
      { name: "status", type: "uint8" },
    ],
  },
  {
    type: "function",
    name: "claimable",
    stateMutability: "view",
    inputs: [{ name: "player", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "createBattle",
    stateMutability: "nonpayable",
    inputs: [
      { name: "entryFee", type: "uint128" },
      { name: "startTime", type: "uint64" },
      { name: "endTime", type: "uint64" },
      { name: "maxPlayers", type: "uint16" },
      { name: "rakeBps", type: "uint16" },
    ],
    outputs: [{ name: "battleId", type: "uint256" }],
  },
  {
    type: "function",
    name: "join",
    stateMutability: "nonpayable",
    inputs: [{ name: "battleId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "settle",
    stateMutability: "nonpayable",
    inputs: [
      { name: "battleId", type: "uint256" },
      { name: "winner", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "refund",
    stateMutability: "nonpayable",
    inputs: [{ name: "battleId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "to", type: "address" }],
    outputs: [],
  },
  {
    type: "event",
    name: "BattleCreated",
    inputs: [
      { indexed: true, name: "battleId", type: "uint256" },
      { indexed: false, name: "entryFee", type: "uint128" },
      { indexed: false, name: "startTime", type: "uint64" },
      { indexed: false, name: "endTime", type: "uint64" },
      { indexed: false, name: "maxPlayers", type: "uint16" },
      { indexed: false, name: "rakeBps", type: "uint16" },
    ],
  },
  {
    type: "event",
    name: "Joined",
    inputs: [
      { indexed: true, name: "battleId", type: "uint256" },
      { indexed: true, name: "player", type: "address" },
    ],
  },
  {
    type: "event",
    name: "BattleSettled",
    inputs: [
      { indexed: true, name: "battleId", type: "uint256" },
      { indexed: true, name: "winner", type: "address" },
      { indexed: false, name: "prize", type: "uint256" },
      { indexed: false, name: "rake", type: "uint256" },
    ],
  },
] as const;
