import { workspace } from "@xano/sdk";
import { registerAuth } from "@xano-sdk/auth";
import { films, developers, recipes, processTemplates } from "./tables/library.js";
import { devSessions, chemistryBatches, userSettings } from "./tables/user-data.js";
import { calcDofFn, calcReciprocityFn, calcDevTimeFn } from "./functions/calc.js";
import { labApi } from "./api/group.js";
import { libraryQueries } from "./api/library.js";
import { sessionQueries } from "./api/sessions.js";
import { chemistryQueries } from "./api/chemistry.js";
import { settingsCalcQueries } from "./api/settings-calc.js";

/**
 * The full-stack-photography backend: a film development lab companion.
 *
 * Auth (user table, signup/login/me) comes from @xano-sdk/auth. Everything else
 * lives in the `lab` API group: the film/developer/recipe library (shared rows
 * have owner_id 0), timer templates, the development log, chemistry batches,
 * per-user settings and the calculators (functions in functions/calc.ts).
 */
const app = workspace("full-stack-photography");

registerAuth(app, { canonical: "authn" });

app
  .registerTables([films, developers, recipes, processTemplates, devSessions, chemistryBatches, userSettings])
  .registerFunctions([calcDofFn, calcReciprocityFn, calcDevTimeFn])
  .registerApiGroups([labApi])
  .registerQueries([...libraryQueries, ...sessionQueries, ...chemistryQueries, ...settingsCalcQueries]);

export default app;
