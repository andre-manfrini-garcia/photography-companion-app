import { query, input, s, c, inp, ref, auth, expr, cmp, col, guard, and, or, qf } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { films, developers, PROCESSES } from "../tables/library.js";
import { devSessions, chemistryBatches } from "../tables/user-data.js";
import { labApi, visibleToCaller } from "./group.js";

const sessionInput = {
  film_id: input.int({ required: true }),
  recipe_id: input.int({ default: 0 }),
  developer_id: input.int({ default: 0 }),
  process: input.enum(PROCESSES, { default: "bw" }),
  roll_label: input.text({ methods: ["trim"] }),
  format: input.text({ methods: ["trim"] }),
  frames: input.int({ default: 0 }),
  camera: input.text({ methods: ["trim"] }),
  ei: input.int({ default: 0 }),
  dilution: input.text({ methods: ["trim"] }),
  temp_c: input.decimal({ default: 20 }),
  dev_time_sec: input.int({ default: 0 }),
  steps_log: input.json(),
  notes: input.text(),
  rating: input.int({ default: 0 }),
  developed_at: input.timestamp(),
};
const sessionRow = {
  film_id: inp("film_id"),
  recipe_id: inp("recipe_id"),
  developer_id: inp("developer_id"),
  process: inp("process"),
  roll_label: inp("roll_label"),
  format: inp("format"),
  frames: inp("frames"),
  camera: inp("camera"),
  ei: inp("ei"),
  dilution: inp("dilution"),
  temp_c: inp("temp_c"),
  dev_time_sec: inp("dev_time_sec"),
  steps_log: inp("steps_log"),
  notes: inp("notes"),
  rating: inp("rating"),
  developed_at: ref("developed_at"),
};
const validateSession = () =>
  [
    s.db.query({
      table: films,
      where: and(expr(col("id"), "=", inp("film_id")), visibleToCaller()),
      returnType: "exists",
      as: "film_ok",
    }),
    s.precondition({ expr: expr(ref("film_ok"), "=", c.bool(true)), error_type: "notfound", error: c.text("Film not found.") }),
    s.precondition({
      expr: and(expr(inp("rating"), ">=", c.int(0)), expr(inp("rating"), "<=", c.int(5))),
      error_type: "inputerror",
      error: c.text("Rating is 0 (unrated) to 5."),
    }),
    s.set_var("developed_at", inp("developed_at")),
    s.conditional({
      when: expr(ref("developed_at"), "=", c.null()),
      then: [s.update_var("developed_at", c.now())],
    }),
  ] as const;

export const listSessions = query({
  name: "dev_sessions",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "The caller's development log, newest first; text search over film, camera, label and notes",
  input: {
    q: input.text({ methods: ["trim"] }),
    film_id: input.int(),
    min_rating: input.int(),
    page: input.int({ default: 1 }),
    per_page: input.int({ default: 25 }),
  },
  stack: [
    s.db.query({
      table: devSessions,
      bind: [
        { table: films, as: "film", join: "inner", where: expr(col("film_id"), "=", col("film.id")) },
        { table: developers, as: "dev", join: "left", where: expr(col("developer_id"), "=", col("dev.id")) },
      ],
      where: and(
        expr(col("user_id"), "=", auth("id")),
        cmp(col("film_id"), "=", inp("film_id"), { ignoreEmpty: true }),
        cmp(col("rating"), ">=", inp("min_rating"), { ignoreEmpty: true }),
        or(
          cmp(col("film.name"), "includes", inp("q"), { ignoreEmpty: true }),
          cmp(col("camera"), "includes", inp("q"), { ignoreEmpty: true }),
          cmp(col("roll_label"), "includes", inp("q"), { ignoreEmpty: true }),
          cmp(col("notes"), "includes", inp("q"), { ignoreEmpty: true }),
          cmp(col("dev.name"), "includes", inp("q"), { ignoreEmpty: true }),
        ),
      ),
      eval: [
        { name: "film.name", as: "film_name" },
        { name: "film.manufacturer", as: "film_manufacturer" },
        { name: "dev.name", as: "developer_name" },
      ],
      sort: [{ sortBy: "developed_at", dir: "desc" }],
      paging: { page: inp("page"), per_page: inp("per_page"), totals: true },
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createSession = query({
  name: "dev_sessions",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  description: "Log a developed roll; batch_ids count one more roll against each chemistry batch used",
  input: { ...sessionInput, batch_ids: input.list(input.int()) },
  stack: [
    ...validateSession(),
    s.db.add({ table: devSessions, row: { ...sessionRow, user_id: auth("id") }, as: "session" }),
    s.foreach({
      as: "batch_id",
      list: inp("batch_ids"),
      body: [
        s.db.increment({
          table: chemistryBatches,
          where: [expr(col("id"), "=", ref("batch_id")), expr(col("user_id"), "=", auth("id"))],
          fieldName: "rolls_processed",
          value: c.int(1),
          returnType: "count",
          as: "bumped",
        }),
      ],
    }),
  ],
  response: ref("session"),
});

export const updateSession = query({
  name: "dev_sessions/{session_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: { session_id: input.int({ required: true }), ...sessionInput },
  stack: [
    s.db.get({ table: devSessions, fieldValue: inp("session_id"), as: "session" }),
    ...guard.owner("session", "user_id", { message: "Session not found.", errorType: "notfound" }),
    ...validateSession(),
    s.db.edit({ table: devSessions, fieldValue: inp("session_id"), row: sessionRow, as: "session" }),
  ],
  response: ref("session"),
});

export const deleteSession = query({
  name: "dev_sessions/{session_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { session_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: devSessions, fieldValue: inp("session_id"), as: "session" }),
    ...guard.owner("session", "user_id", { message: "Session not found.", errorType: "notfound" }),
    s.db.del({ table: devSessions, fieldValue: inp("session_id") }),
  ],
  response: { deleted: c.bool(true) },
});

export const filmStats = query({
  name: "stats/films",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "Per-film totals from the caller's log (rolls, frames, last developed) and the mean rating of rated rolls",
  stack: [
    s.db.query({
      table: devSessions,
      where: expr(col("user_id"), "=", auth("id")),
      returnType: "aggregate",
      aggregate: {
        group: [{ name: "film_id", as: "film_id" }],
        eval: [
          { name: "id", as: "rolls", filters: [qf.count()] },
          { name: "frames", as: "frames", filters: [qf.sum()] },
          { name: "developed_at", as: "last_developed_at", filters: [qf.max()] },
          { name: "ei", as: "avg_ei", filters: [qf.avg()] },
        ],
        sort: [{ sortBy: "rolls", dir: "desc" }],
      },
      as: "totals",
    }),
    s.db.query({
      table: devSessions,
      where: [expr(col("user_id"), "=", auth("id")), expr(col("rating"), ">", c.int(0))],
      returnType: "aggregate",
      aggregate: {
        group: [{ name: "film_id", as: "film_id" }],
        eval: [
          { name: "rating", as: "avg_rating", filters: [qf.avg()] },
          { name: "id", as: "rated_rolls", filters: [qf.count()] },
        ],
      },
      as: "ratings",
    }),
  ],
  response: { totals: ref("totals"), ratings: ref("ratings") },
});

export const sessionQueries = [listSessions, createSession, updateSession, deleteSession, filmStats];

