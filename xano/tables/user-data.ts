import { table, f } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { films, recipes, developers, PROCESSES } from "./library.js";

export const devSessions = table({
  name: "dev_sessions",
  description: "One developed roll (or sheet batch): what was shot, how it was developed, how it came out",
  schema: {
    user_id: f.tableRef(userTable, { required: true }),
    film_id: f.tableRef(films, { required: true }),
    recipe_id: f.tableRef(recipes, { default: 0 }),
    developer_id: f.tableRef(developers, { default: 0 }),
    process: f.enum(PROCESSES, { default: "bw" }),
    roll_label: f.text({ methods: ["trim"] }),
    format: f.text({ methods: ["trim"] }),
    frames: f.int({ default: 0 }),
    camera: f.text({ methods: ["trim"] }),
    ei: f.int({ default: 0 }),
    dilution: f.text({ methods: ["trim"] }),
    temp_c: f.decimal({ default: 20 }),
    dev_time_sec: f.int({ default: 0, description: "Actual developer time used" }),
    steps_log: f.json({ description: "[{ key, name, planned_sec, actual_sec }] recorded by the timer" }),
    notes: f.text(),
    rating: f.int({ default: 0, methods: ["min:0", "max:5"] }),
    developed_at: f.timestamp(),
  },
  index: [
    { type: "btree", fields: [{ name: "user_id" }] },
    { type: "btree", fields: [{ name: "film_id" }] },
  ],
});

export const BATCH_KINDS = [
  "developer",
  "stop",
  "fixer",
  "bleach",
  "blix",
  "stabilizer",
  "wetting",
  "c41_kit",
  "e6_kit",
  "other",
] as const;

export const chemistryBatches = table({
  name: "chemistry_batches",
  description: "Mixed working solutions, with capacity and shelf life for exhaustion warnings",
  schema: {
    user_id: f.tableRef(userTable, { required: true }),
    chemical: f.text({ required: true, methods: ["trim"] }),
    kind: f.enum(BATCH_KINDS, { default: "other" }),
    developer_id: f.tableRef(developers, { default: 0 }),
    mixed_at: f.timestamp(),
    volume_ml: f.int({ default: 1000 }),
    rolls_processed: f.int({ default: 0 }),
    capacity_rolls: f.int({ default: 0, description: "0 = untracked" }),
    shelf_life_days: f.int({ default: 0, description: "0 = untracked" }),
    time_comp_pct_per_roll: f.decimal({
      default: 0,
      description: "Developer time increase per roll already processed (C-41 kits), percent",
    }),
    notes: f.text(),
    retired: f.bool({ default: false }),
  },
  index: [{ type: "btree", fields: [{ name: "user_id" }] }],
});

export const userSettings = table({
  name: "user_settings",
  description: "One row per user: theme, darkroom brightness, units and timer cues",
  schema: {
    user_id: f.tableRef(userTable, { required: true }),
    theme: f.enum(["light", "dark", "darkroom"], { default: "dark" }),
    darkroom_brightness: f.enum(["low", "medium", "high"], { default: "medium" }),
    temp_unit: f.enum(["c", "f"], { default: "c" }),
    sound: f.bool({ default: true }),
    vibration: f.bool({ default: true }),
    keep_awake: f.bool({ default: true }),
    default_tank_ml: f.int({ default: 500 }),
  },
  index: [{ type: "unique", fields: [{ name: "user_id" }] }],
});

export const timerSequences = table({
  name: "timer_sequences",
  description: "A user's own darkroom timers: named steps run one after another",
  schema: {
    user_id: f.tableRef(userTable, { required: true }),
    name: f.text({ required: true, methods: ["trim"] }),
    steps: f.json({
      description:
        "[{ key, name, duration_sec, agitation_initial_sec, agitation_interval_sec, agitation_duration_sec, is_dev }]",
    }),
    auto_advance: f.bool({ default: false, description: "Roll into the next step on its own instead of waiting for a tap" }),
  },
  index: [{ type: "btree", fields: [{ name: "user_id" }] }],
});
