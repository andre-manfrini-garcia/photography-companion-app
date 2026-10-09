import { table, f } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { FILM_SEED, DEVELOPER_SEED, RECIPE_SEED, PROCESS_TEMPLATE_SEED } from "../seed/library.js";

export const PROCESSES = ["bw", "c41", "e6"] as const;

/**
 * Shared library rows carry owner_id 0; a user's custom rows carry their id.
 */
export const films = table({
  name: "films",
  description: "Film stocks: seeded library rows (owner_id 0) plus each user's custom films",
  schema: {
    name: f.text({ required: true, methods: ["trim"] }),
    manufacturer: f.text({ methods: ["trim"] }),
    process: f.enum(PROCESSES, { default: "bw" }),
    iso: f.int({ default: 100 }),
    formats: f.text({ array: true }),
    reciprocity_p: f.decimal({ default: 1.3, description: "Schwarzschild exponent: corrected = metered ^ p" }),
    reciprocity_threshold_sec: f.decimal({ default: 1, description: "No correction below this metered time" }),
    reciprocity_table: f.json({
      description: "Manufacturer points [{ metered, corrected }] in seconds, ascending",
    }),
    reciprocity_notes: f.text(),
    notes: f.text(),
    owner_id: f.tableRef(userTable, { default: 0 }),
  },
  index: [{ type: "btree", fields: [{ name: "owner_id" }] }],
  seed: FILM_SEED,
});

export const developers = table({
  name: "developers",
  description: "Developers and chemistry kits with their common dilutions",
  schema: {
    name: f.text({ required: true, methods: ["trim"] }),
    manufacturer: f.text({ methods: ["trim"] }),
    process: f.enum(PROCESSES, { default: "bw" }),
    dilutions: f.text({ array: true }),
    one_shot: f.bool({ default: true }),
    capacity_rolls_per_liter: f.int({ default: 0, description: "0 = one-shot / not tracked" }),
    shelf_life_days: f.int({ default: 0 }),
    notes: f.text(),
    owner_id: f.tableRef(userTable, { default: 0 }),
  },
  index: [{ type: "btree", fields: [{ name: "owner_id" }] }],
  seed: DEVELOPER_SEED,
});

export const recipes = table({
  name: "recipes",
  description: "Film + developer + dilution + EI + temperature + time + agitation",
  schema: {
    film_id: f.tableRef(films, { required: true }),
    developer_id: f.tableRef(developers, { required: true }),
    process: f.enum(PROCESSES, { default: "bw" }),
    dilution: f.text({ methods: ["trim"] }),
    ei: f.int({ default: 100 }),
    temp_c: f.decimal({ default: 20 }),
    time_sec: f.int({ default: 600 }),
    agitation: f.text({ description: "Human description of the agitation scheme" }),
    agitation_initial_sec: f.int({ default: 30 }),
    agitation_interval_sec: f.int({ default: 60 }),
    agitation_duration_sec: f.int({ default: 10 }),
    notes: f.text(),
    owner_id: f.tableRef(userTable, { default: 0 }),
  },
  index: [
    { type: "btree", fields: [{ name: "owner_id" }] },
    { type: "btree", fields: [{ name: "film_id" }] },
  ],
  seed: RECIPE_SEED,
});

export const processTemplates = table({
  name: "process_templates",
  description: "Ordered timer steps for a process type; seeded defaults plus user copies",
  schema: {
    name: f.text({ required: true, methods: ["trim"] }),
    process: f.enum(PROCESSES, { default: "bw" }),
    steps: f.json({
      description:
        "[{ key, name, duration_sec, agitation_initial_sec, agitation_interval_sec, agitation_duration_sec, is_dev }]",
    }),
    is_default: f.bool({ default: false }),
    owner_id: f.tableRef(userTable, { default: 0 }),
  },
  index: [{ type: "btree", fields: [{ name: "owner_id" }] }],
  seed: PROCESS_TEMPLATE_SEED,
});
