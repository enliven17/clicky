import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

const COOLDOWN_MS = 60 * 60_000;

/** One faucet drip per wallet per hour. Returns false while cooling down. */
export const claim = internalMutation({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    const now = Date.now();
    const last = await ctx.db
      .query("faucetClaims")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .unique();
    if (last && now - last.claimedAt < COOLDOWN_MS) return false;
    if (last) await ctx.db.patch(last._id, { claimedAt: now });
    else await ctx.db.insert("faucetClaims", { owner, claimedAt: now });
    return true;
  },
});

export const release = internalMutation({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    const last = await ctx.db
      .query("faucetClaims")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .unique();
    if (last) await ctx.db.delete(last._id);
  },
});
