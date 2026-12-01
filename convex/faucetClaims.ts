import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

const COOLDOWN_MS = 60 * 60_000;
/** Fresh keypairs are free, so the per-wallet cooldown alone can't stop a script from draining the faucet. */
const MAX_DRIPS_PER_HOUR = 60;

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
    const recent = await ctx.db
      .query("faucetClaims")
      .withIndex("by_claimedAt", (q) => q.gte("claimedAt", now - COOLDOWN_MS))
      .take(MAX_DRIPS_PER_HOUR);
    if (recent.length >= MAX_DRIPS_PER_HOUR) throw new ConvexError("Faucet is busy, try again in a few minutes");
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
