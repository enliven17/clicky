/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as battles from "../battles.js";
import type * as bets from "../bets.js";
import type * as crons from "../crons.js";
import type * as feed from "../feed.js";
import type * as feedActions from "../feedActions.js";
import type * as lib_coingecko from "../lib/coingecko.js";
import type * as lib_decimal from "../lib/decimal.js";
import type * as lib_grid from "../lib/grid.js";
import type * as streamer from "../streamer.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  battles: typeof battles;
  bets: typeof bets;
  crons: typeof crons;
  feed: typeof feed;
  feedActions: typeof feedActions;
  "lib/coingecko": typeof lib_coingecko;
  "lib/decimal": typeof lib_decimal;
  "lib/grid": typeof lib_grid;
  streamer: typeof streamer;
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
