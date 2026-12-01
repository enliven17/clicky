import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("prune old swaps", { minutes: 30 }, internal.feed.pruneTicks, {});
crons.interval("schedule battle rounds", { minutes: 5 }, internal.battleActions.scheduleRounds, {});
export default crons;
