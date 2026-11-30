import { defineFunction, input, s, c, inp, ref, expr, col, and, guard, expect, obj, type Value } from "@xano/sdk";
import { films, developers, recipes, PROCESSES } from "../tables/library.js";
import { devSessions, chemistryBatches, timerSequences } from "../tables/user-data.js";
import { visibleTo } from "../api/group.js";
import { cleanTimerStepsFn, isTrue } from "./timers.js";

/**
 * The writes behind the app's key actions, taking the user id as an input so
 * workflow tests can run them as any user. The endpoints pass `auth("id")`.
 */

/** Asserts the row bound to `rowVar` exists and belongs to `user_id`; 404 either way. */
const ownedBy = (rowVar: string, message: string) =>
  [
    guard.found(rowVar, { message }),
    guard.require(expr(ref(`${rowVar}.user_id`), "=", inp("user_id")), { errorType: "notfound", message }),
  ] as const;

/** An optional library reference (0 = none) must be shared or the user's own. */
const optionalVisible = (tbl: typeof developers | typeof recipes, idInput: string, label: string, as: string, userId: Value) =>
  s.conditional({
    when: expr(inp(idInput), ">", c.int(0)),
    then: [
      s.db.query({ table: tbl, where: and(expr(col("id"), "=", inp(idInput)), visibleTo(userId)), returnType: "exists", as }),
      s.precondition({ expr: expr(ref(as), "=", c.bool(true)), error_type: "notfound", error: c.text(`${label} not found.`) }),
    ],
  });

/**
 * Checks a dev-log entry's references and rating for `userId`: the film, and the
 * developer and recipe when set, must be shared or the user's own.
 */
export const checkSessionRefs = (userId: Value, filmMock?: Record<string, Value>) =>
  [
    s.db.query({
      table: films,
      where: and(expr(col("id"), "=", inp("film_id")), visibleTo(userId)),
      returnType: "exists",
      as: "film_ok",
      ...(filmMock ? { mock: filmMock } : {}),
    }),
    s.precondition({ expr: expr(ref("film_ok"), "=", c.bool(true)), error_type: "notfound", error: c.text("Film not found.") }),
    optionalVisible(developers, "developer_id", "Developer", "developer_ok", userId),
    optionalVisible(recipes, "recipe_id", "Recipe", "recipe_ok", userId),
    s.precondition({
      expr: and(expr(inp("rating"), ">=", c.int(0)), expr(inp("rating"), "<=", c.int(5))),
      error_type: "inputerror",
      error: c.text("Rating is 0 (unrated) to 5."),
    }),
  ] as const;

const VALID_STEPS = c.array([{ key: "dev", name: "Develop", duration_sec: 600 }]);

/** Creates (sequence_id 0) or updates one of the user's custom timers. */
export const saveTimerSequenceFn = defineFunction({
  name: "save_timer_sequence",
  description: "Create or update a user's custom timer after checking its name and steps",
  input: {
    user_id: input.int({ required: true }),
    sequence_id: input.int({ default: 0 }),
    name: input.text({ required: true, methods: ["trim"] }),
    steps: input.json({ required: true }),
    auto_advance: input.bool({ default: false }),
  },
  stack: [
    s.precondition({
      expr: isTrue("($input.name|strlen) > 0 && ($input.name|strlen) <= 60"),
      error_type: "inputerror",
      error: c.text("Give the timer a name of up to 60 characters."),
    }),
    s.function.run({ fn: cleanTimerStepsFn, input: { steps: inp("steps") }, as: "steps" }),
    s.set_var("sequence", c.null()),
    s.conditional({
      when: expr(inp("sequence_id"), ">", c.int(0)),
      then: [
        s.db.get({
          table: timerSequences,
          fieldValue: inp("sequence_id"),
          as: "existing",
          mock: { "another user's timer is not found": c.obj({ id: 5, user_id: 2 }) },
        }),
        ...ownedBy("existing", "Timer not found."),
        s.db.edit({
          table: timerSequences,
          fieldValue: inp("sequence_id"),
          row: { name: inp("name"), steps: ref("steps"), auto_advance: inp("auto_advance") },
          as: "edited",
        }),
        s.update_var("sequence", ref("edited")),
      ],
      else: [
        s.db.add({
          table: timerSequences,
          row: { user_id: inp("user_id"), name: inp("name"), steps: ref("steps"), auto_advance: inp("auto_advance") },
          as: "added",
        }),
        s.update_var("sequence", ref("added")),
      ],
    }),
  ],
  response: ref("sequence"),
  tests: [
    {
      name: "another user's timer is not found",
      input: { user_id: c.int(1), sequence_id: c.int(5), name: c.text("Mine now"), steps: VALID_STEPS },
      expect: [expect.to_throw(c.text("Timer not found"))],
    },
    {
      name: "rejects a blank name",
      input: { user_id: c.int(1), name: c.text("   "), steps: VALID_STEPS },
      expect: [expect.to_throw(c.text("name of up to 60"))],
    },
    {
      name: "rejects bad steps",
      input: { user_id: c.int(1), name: c.text("Fix"), steps: c.array([]) },
      expect: [expect.to_throw(c.text("at least one step"))],
    },
  ],
});

/** Deletes one of the user's custom timers. */
export const deleteTimerSequenceFn = defineFunction({
  name: "delete_timer_sequence",
  description: "Delete a user's custom timer",
  input: { user_id: input.int({ required: true }), sequence_id: input.int({ required: true }) },
  stack: [
    s.db.get({
      table: timerSequences,
      fieldValue: inp("sequence_id"),
      as: "existing",
      mock: { "another user's timer is not deleted": c.obj({ id: 5, user_id: 2 }) },
    }),
    ...ownedBy("existing", "Timer not found."),
    s.db.del({ table: timerSequences, fieldValue: inp("sequence_id") }),
  ],
  response: { deleted: c.bool(true) },
  tests: [
    {
      name: "another user's timer is not deleted",
      input: { user_id: c.int(1), sequence_id: c.int(5) },
      expect: [expect.to_throw(c.text("Timer not found"))],
    },
    {
      name: "a missing timer is not found",
      input: { user_id: c.int(1), sequence_id: c.int(999) },
      expect: [expect.to_throw(c.text("Timer not found"))],
    },
  ],
});

/**
 * Logs a developed roll for the user. The film must be shared or the user's own;
 * each of the user's batches in batch_ids counts one more roll (others are skipped).
 */
export const logDevSessionFn = defineFunction({
  name: "log_dev_session",
  description: "Log a developed roll and count it against the chemistry batches used",
  input: {
    user_id: input.int({ required: true }),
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
    batch_ids: input.list(input.int()),
  },
  stack: [
    // Tests past the film check stand in a visible film, as the test database is empty.
    ...checkSessionRefs(
      inp("user_id"),
      Object.fromEntries(
        ["rejects a rating above 5", "a developer the user cannot see is not found", "a recipe the user cannot see is not found"].map(
          (name) => [name, c.bool(true)],
        ),
      ),
    ),
    s.set_var("developed_at", inp("developed_at")),
    s.conditional({
      when: expr(ref("developed_at"), "=", c.null()),
      then: [s.update_var("developed_at", c.now())],
    }),
    s.db.add({
      table: devSessions,
      row: {
        user_id: inp("user_id"),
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
      },
      as: "session",
    }),
    s.foreach({
      as: "batch_id",
      list: inp("batch_ids"),
      body: [
        s.db.increment({
          table: chemistryBatches,
          where: [expr(col("id"), "=", ref("batch_id")), expr(col("user_id"), "=", inp("user_id"))],
          fieldName: "rolls_processed",
          value: c.int(1),
          returnType: "count",
          as: "bumped",
        }),
      ],
    }),
  ],
  response: ref("session"),
  tests: [
    {
      name: "a film the user cannot see is not found",
      input: { user_id: c.int(1), film_id: c.int(999) },
      expect: [expect.to_throw(c.text("Film not found"))],
    },
    {
      name: "rejects a rating above 5",
      input: { user_id: c.int(1), film_id: c.int(1), rating: c.int(6) },
      expect: [expect.to_throw(c.text("Rating is 0"))],
    },
    {
      name: "a developer the user cannot see is not found",
      input: { user_id: c.int(1), film_id: c.int(1), developer_id: c.int(999) },
      expect: [expect.to_throw(c.text("Developer not found"))],
    },
    {
      name: "a recipe the user cannot see is not found",
      input: { user_id: c.int(1), film_id: c.int(1), recipe_id: c.int(999) },
      expect: [expect.to_throw(c.text("Recipe not found"))],
    },
  ],
});

/** Counts rolls through one of the user's batches (negative corrects a mistake). */
export const useChemistryBatchFn = defineFunction({
  name: "use_chemistry_batch",
  description: "Count rolls processed through a user's chemistry batch",
  input: {
    user_id: input.int({ required: true }),
    batch_id: input.int({ required: true }),
    rolls: input.int({ default: 1 }),
  },
  stack: [
    s.precondition({
      expr: and(expr(inp("rolls"), ">=", c.int(-100)), expr(inp("rolls"), "<=", c.int(100))),
      error_type: "inputerror",
      error: c.text("Count between -100 and 100 rolls at a time."),
    }),
    s.db.increment({
      table: chemistryBatches,
      where: [expr(col("id"), "=", inp("batch_id")), expr(col("user_id"), "=", inp("user_id"))],
      fieldName: "rolls_processed",
      value: inp("rolls"),
      returnType: "count",
      as: "changed",
    }),
    s.precondition({
      expr: expr(ref("changed"), ">", c.int(0)),
      error_type: "notfound",
      error: c.text("Batch not found."),
    }),
    s.db.get({ table: chemistryBatches, fieldValue: inp("batch_id"), as: "batch" }),
    guard.found("batch", { message: "Batch not found." }),
    s.conditional({
      when: expr(ref("batch.rolls_processed"), "<", c.int(0)),
      then: [s.db.patch({ table: chemistryBatches, fieldValue: inp("batch_id"), data: obj({ rolls_processed: c.int(0) }), as: "batch" })],
    }),
  ],
  response: ref("batch"),
  tests: [
    {
      name: "a batch the user does not own is not found",
      input: { user_id: c.int(1), batch_id: c.int(999) },
      expect: [expect.to_throw(c.text("Batch not found"))],
    },
    {
      name: "rejects a huge roll count",
      input: { user_id: c.int(1), batch_id: c.int(1), rolls: c.int(5000) },
      expect: [expect.to_throw(c.text("between -100 and 100"))],
    },
  ],
});

export const labFns = [saveTimerSequenceFn, deleteTimerSequenceFn, logDevSessionFn, useChemistryBatchFn];
