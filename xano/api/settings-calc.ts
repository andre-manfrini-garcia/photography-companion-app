import { query, input, s, c, inp, ref, auth, expr, guard, and, col } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { userSettings } from "../tables/user-data.js";
import { films } from "../tables/library.js";
import { calcDofFn, calcReciprocityFn, calcDevTimeFn } from "../functions/calc.js";
import { labApi, visibleToCaller } from "./group.js";

// ───────────────────────── settings ─────────────────────────

export const getSettings = query({
  name: "settings",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "The caller's settings, created with defaults on first read",
  stack: [
    s.db.get({ table: userSettings, fieldName: "user_id", fieldValue: auth("id"), as: "settings" }),
    s.conditional({
      when: expr(ref("settings"), "=", c.null()),
      then: [s.db.add({ table: userSettings, row: { user_id: auth("id") }, as: "settings" })],
    }),
  ],
  response: ref("settings"),
});

export const saveSettings = query({
  name: "settings",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: {
    theme: input.enum(["light", "dark", "darkroom"], { default: "dark" }),
    darkroom_brightness: input.enum(["low", "medium", "high"], { default: "medium" }),
    temp_unit: input.enum(["c", "f"], { default: "c" }),
    sound: input.bool({ default: true }),
    vibration: input.bool({ default: true }),
    keep_awake: input.bool({ default: true }),
    default_tank_ml: input.int({ default: 500 }),
  },
  stack: [
    s.db.add_or_edit({
      table: userSettings,
      fieldName: "user_id",
      fieldValue: auth("id"),
      row: {
        user_id: auth("id"),
        theme: inp("theme"),
        darkroom_brightness: inp("darkroom_brightness"),
        temp_unit: inp("temp_unit"),
        sound: inp("sound"),
        vibration: inp("vibration"),
        keep_awake: inp("keep_awake"),
        default_tank_ml: inp("default_tank_ml"),
      },
      as: "settings",
    }),
  ],
  response: ref("settings"),
});

// ───────────────────────── calculators ─────────────────────────

export const reciprocityQuery = query({
  name: "calc/reciprocity",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  description: "Corrected exposure. With film_id, the film's exponent and table; otherwise the given exponent",
  input: {
    metered_sec: input.decimal({ required: true }),
    film_id: input.int({ default: 0 }),
    p: input.decimal({ default: 1.3 }),
    threshold_sec: input.decimal({ default: 1 }),
  },
  stack: [
    s.set_var("p", inp("p")),
    s.set_var("threshold", inp("threshold_sec")),
    s.set_var("points", c.array([])),
    s.set_var("film_name", c.null()),
    s.set_var("film_notes", c.null()),
    s.conditional({
      when: expr(inp("film_id"), ">", c.int(0)),
      then: [
        s.db.query({
          table: films,
          where: and(expr(col("id"), "=", inp("film_id")), visibleToCaller()),
          returnType: "single",
          as: "film",
        }),
        guard.found("film", { message: "Film not found." }),
        s.update_var("p", ref("film.reciprocity_p")),
        s.update_var("threshold", ref("film.reciprocity_threshold_sec")),
        s.update_var("points", ref("film.reciprocity_table")),
        s.update_var("film_name", ref("film.name")),
        s.update_var("film_notes", ref("film.reciprocity_notes")),
      ],
    }),
    s.function.run({
      fn: calcReciprocityFn,
      input: {
        metered_sec: inp("metered_sec"),
        p: ref("p"),
        threshold_sec: ref("threshold"),
        table: ref("points"),
      },
      as: "result",
    }),
  ],
  response: {
    metered_sec: inp("metered_sec"),
    formula_sec: ref("result.formula_sec"),
    formula_stops: ref("result.formula_stops"),
    table_sec: ref("result.table_sec"),
    p: ref("p"),
    threshold_sec: ref("threshold"),
    film_name: ref("film_name"),
    notes: ref("film_notes"),
  },
});

export const dofQuery = query({
  name: "calc/dof",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: {
    focal_mm: input.decimal({ required: true }),
    aperture: input.decimal({ required: true }),
    distance_m: input.decimal({ required: true }),
    format: input.enum(["35mm", "645", "6x6", "6x7", "4x5"], { default: "35mm" }),
    coc_mm: input.decimal({ default: 0 }),
  },
  stack: [
    s.function.run({
      fn: calcDofFn,
      input: {
        focal_mm: inp("focal_mm"),
        aperture: inp("aperture"),
        distance_m: inp("distance_m"),
        format: inp("format"),
        coc_mm: inp("coc_mm"),
      },
      as: "result",
    }),
  ],
  response: {
    near_m: ref("result.near_m"),
    far_m: ref("result.far_m"),
    total_m: ref("result.total_m"),
    far_is_infinity: ref("result.far_is_infinity"),
    hyperfocal_m: ref("result.hyperfocal_m"),
    coc_mm: ref("result.coc_mm"),
  },
});

export const devTimeQuery = query({
  name: "calc/dev_time",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: {
    base_time_sec: input.int({ required: true }),
    recipe_temp_c: input.decimal({ default: 20 }),
    actual_temp_c: input.decimal({ default: 20 }),
    recipe_ei: input.int({ default: 0 }),
    target_ei: input.int({ default: 0 }),
    process: input.enum(["bw", "c41", "e6"], { default: "bw" }),
    extra_pct: input.decimal({ default: 0 }),
  },
  stack: [
    s.function.run({
      fn: calcDevTimeFn,
      input: {
        base_time_sec: inp("base_time_sec"),
        recipe_temp_c: inp("recipe_temp_c"),
        actual_temp_c: inp("actual_temp_c"),
        recipe_ei: inp("recipe_ei"),
        target_ei: inp("target_ei"),
        process: inp("process"),
        extra_pct: inp("extra_pct"),
      },
      as: "result",
    }),
  ],
  response: {
    adjusted_time_sec: ref("result.adjusted_time_sec"),
    temp_factor: ref("result.temp_factor"),
    push_stops: ref("result.push_stops"),
    push_factor: ref("result.push_factor"),
    warnings: ref("result.warnings"),
  },
});

export const settingsCalcQueries = [getSettings, saveSettings, reciprocityQuery, dofQuery, devTimeQuery];
