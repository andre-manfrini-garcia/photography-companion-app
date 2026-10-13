import { apiGroup, or, expr, col, c, auth } from "@xano/sdk";

export const labApi = apiGroup({
  name: "lab",
  canonical: "darkroom-lab",
  description: "Film library, recipes, timer templates, custom timers, dev log, chemistry, settings and calculators",
});

/** Library rows a caller may see: the shared ones (owner 0) and their own. */
export const visibleToCaller = () => or(expr(col("owner_id"), "=", c.int(0)), expr(col("owner_id"), "=", auth("id")));

export const READ_ONLY = "Not found, or a shared library item (read-only). Duplicate it to make your own version.";
