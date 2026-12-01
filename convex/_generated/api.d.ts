/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as battleActions from "../battleActions.js";
import type * as battles from "../battles.js";
import type * as bets from "../bets.js";
import type * as config from "../config.js";
import type * as lib_abi from "../lib/abi.js";
import type * as lib_grid from "../lib/grid.js";
import type * as lib_market from "../lib/market.js";
import type * as quote from "../quote.js";
import type * as settle from "../settle.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  battleActions: typeof battleActions;
  battles: typeof battles;
  bets: typeof bets;
  config: typeof config;
  "lib/abi": typeof lib_abi;
  "lib/grid": typeof lib_grid;
  "lib/market": typeof lib_market;
  quote: typeof quote;
  settle: typeof settle;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
