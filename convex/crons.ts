import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("prune old swaps", { minutes: 30 }, internal.feed.pruneTicks, {});
export default crons;
