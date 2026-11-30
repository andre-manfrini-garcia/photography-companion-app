import { apiGroup, or, expr, col, c, auth, inp, ref, withFilters, fl, type Value } from "@xano/sdk";

export const labApi = apiGroup({
  name: "lab",
  canonical: "darkroom-lab",
  description: "Film library, recipes, timer templates, custom timers, dev log, chemistry, settings and calculators",
});

/** Library rows a user may see: the shared ones (owner 0) and their own. */
export const visibleTo = (userId: Value) => or(expr(col("owner_id"), "=", c.int(0)), expr(col("owner_id"), "=", userId));

/** Library rows the caller may see. */
export const visibleToCaller = () => visibleTo(auth("id"));

export const READ_ONLY = "Not found, or a shared library item (read-only). Duplicate it to make your own version.";

/**
 * An optional column on an edit: its input is `nullable: true`, so one the caller leaves out binds
 * null and the edit keeps the stored value instead of blanking it. Sending "" still clears it.
 */
export const keepIfOmitted = (name: string, storedVar: string) =>
  withFilters(inp(name), fl.first_notnull(ref(`${storedVar}.${name}`)));
