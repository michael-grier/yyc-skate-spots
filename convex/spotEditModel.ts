import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/** The spot's one staged edit, waiting for review or sent back to its owner. */
export async function spotEditFor(ctx: QueryCtx | MutationCtx, spotId: Id<"spots">) {
  return await ctx.db
    .query("spotEdits")
    .withIndex("by_spotId", (q) => q.eq("spotId", spotId))
    .unique();
}
