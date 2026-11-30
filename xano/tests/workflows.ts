import { workflowTest, s, c, ref, obj } from "@xano/sdk";
import { signupQuery, loginQuery } from "@xano-sdk/auth";
import { films } from "../tables/library.js";
import { chemistryBatches } from "../tables/user-data.js";
import {
  saveTimerSequenceFn,
  deleteTimerSequenceFn,
  logDevSessionFn,
  useChemistryBatchFn,
} from "../functions/lab.js";

/**
 * End-to-end checks of the app's key actions. Each run starts on an empty
 * database, so every test makes its own users and rows. `s.api.call` does not
 * enforce auth, so the user-scoped actions are driven through the functions
 * their endpoints call, with the user id passed in.
 */

const signup = (name: string, as: string) =>
  s.api.call({
    api: signupQuery,
    input: { name: c.text(name), email: c.text(`${name.toLowerCase()}@example.com`), password: c.text("Darkroom-2026!") },
    as,
  });

export const signupLoginTest = workflowTest({
  name: "key action: sign up and log in",
  description: "A new user signs up, logs in with the right password, and is refused with a wrong one",
  stack: [
    signup("Ada", "signup"),
    s.expect.to_not_be_null({ expr: ref("signup.authToken") }),
    s.expect.to_be_greater_than({ expr: ref("signup.user_id"), value: c.int(0) }),
    s.api.call({
      api: loginQuery,
      input: { email: c.text("ada@example.com"), password: c.text("Darkroom-2026!") },
      as: "login",
    }),
    s.expect.to_not_be_null({ expr: ref("login.authToken") }),
    s.api.call({
      api: loginQuery,
      input: { email: c.text("ada@example.com"), password: c.text("wrong-password") },
      as: "bad",
    }),
    s.expect.to_not_be_defined({ expr: ref("bad.authToken") }),
    s.expect.to_be_defined({ expr: ref("bad.code") }),
  ],
});

export const customTimerTest = workflowTest({
  name: "key action: save, edit and delete a custom timer",
  description: "A user saves a timer, renames it, and deletes it; the steps come back cleaned",
  stack: [
    signup("Ben", "ben"),
    s.function.call({
      fn: saveTimerSequenceFn,
      input: {
        user_id: ref("ben.user_id"),
        sequence_id: c.int(0),
        name: c.text("HC-110 B"),
        steps: c.array([
          { key: "dev", name: "Develop", duration_sec: 300, agitation_initial_sec: 30, agitation_interval_sec: 60, agitation_duration_sec: 10 },
          { key: "fix", name: "Fix", duration_sec: "240" },
        ]),
        auto_advance: c.bool(true),
      },
      as: "created",
    }),
    s.expect.to_equal({ expr: ref("created.user_id"), value: ref("ben.user_id") }),
    s.expect.to_equal({ expr: ref("created.name"), value: c.text("HC-110 B") }),
    s.expect.to_equal({ expr: ref("created.steps.1.duration_sec"), value: c.int(240) }),
    s.expect.to_be_true({ expr: ref("created.auto_advance") }),
    s.function.call({
      fn: saveTimerSequenceFn,
      input: {
        user_id: ref("ben.user_id"),
        sequence_id: ref("created.id"),
        name: c.text("HC-110 B (warm)"),
        steps: c.array([{ key: "dev", name: "Develop", duration_sec: 270 }]),
        auto_advance: c.bool(false),
      },
      as: "edited",
    }),
    s.expect.to_equal({ expr: ref("edited.id"), value: ref("created.id") }),
    s.expect.to_equal({ expr: ref("edited.name"), value: c.text("HC-110 B (warm)") }),
    s.function.call({
      fn: deleteTimerSequenceFn,
      input: { user_id: ref("ben.user_id"), sequence_id: ref("created.id") },
      as: "deleted",
    }),
    s.expect.to_be_true({ expr: ref("deleted.deleted") }),
  ],
});

export const logRollTest = workflowTest({
  name: "key action: log a developed roll and track chemistry",
  description:
    "A user logs a roll with their own film; only their own chemistry batch counts it, and counting more rolls updates the batch",
  stack: [
    signup("Cleo", "cleo"),
    signup("Dan", "dan"),
    s.db.add({ table: films, row: { name: "Test Pan 400", owner_id: ref("cleo.user_id"), process: "bw", iso: 400 }, as: "film" }),
    s.db.add({ table: chemistryBatches, row: { user_id: ref("cleo.user_id"), chemical: "HC-110", capacity_rolls: 10 }, as: "mine" }),
    s.db.add({ table: chemistryBatches, row: { user_id: ref("dan.user_id"), chemical: "Rodinal" }, as: "theirs" }),
    s.set_var("batches", obj({ ids: [ref("mine.id"), ref("theirs.id")] })),
    s.function.call({
      fn: logDevSessionFn,
      input: {
        user_id: ref("cleo.user_id"),
        film_id: ref("film.id"),
        recipe_id: c.int(0),
        developer_id: c.int(0),
        process: c.text("bw"),
        roll_label: c.text("Roll 1"),
        format: c.text("135"),
        frames: c.int(36),
        camera: c.text("FM2"),
        ei: c.int(400),
        dilution: c.text("1+31"),
        temp_c: c.decimal(20),
        dev_time_sec: c.int(300),
        steps_log: c.array([]),
        notes: c.text(""),
        rating: c.int(4),
        developed_at: c.null(),
        batch_ids: ref("batches.ids"),
      },
      as: "session",
    }),
    s.expect.to_equal({ expr: ref("session.user_id"), value: ref("cleo.user_id") }),
    s.expect.to_equal({ expr: ref("session.film_id"), value: ref("film.id") }),
    s.expect.to_not_be_null({ expr: ref("session.developed_at") }),
    s.db.get({ table: chemistryBatches, fieldValue: ref("mine.id"), as: "mine_after" }),
    s.db.get({ table: chemistryBatches, fieldValue: ref("theirs.id"), as: "theirs_after" }),
    s.expect.to_equal({ expr: ref("mine_after.rolls_processed", { safe: true }), value: c.int(1) }),
    s.expect.to_equal({ expr: ref("theirs_after.rolls_processed", { safe: true }), value: c.int(0) }),
    s.function.call({
      fn: useChemistryBatchFn,
      input: { user_id: ref("cleo.user_id"), batch_id: ref("mine.id"), rolls: c.int(2) },
      as: "used",
    }),
    s.expect.to_equal({ expr: ref("used.rolls_processed"), value: c.int(3) }),
    s.function.call({
      fn: useChemistryBatchFn,
      input: { user_id: ref("cleo.user_id"), batch_id: ref("mine.id"), rolls: c.int(-10) },
      as: "corrected",
    }),
    s.expect.to_equal({ expr: ref("corrected.rolls_processed"), value: c.int(0) }),
  ],
});

export const workflowTests = [signupLoginTest, customTimerTest, logRollTest];
