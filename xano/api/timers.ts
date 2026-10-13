import { query, input, s, c, inp, ref, auth, expr, col } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { timerSequences } from "../tables/user-data.js";
import { saveTimerSequenceFn, deleteTimerSequenceFn } from "../functions/lab.js";
import { labApi } from "./group.js";

const sequenceInput = {
  name: input.text({ required: true, methods: ["trim"] }),
  steps: input.json({ required: true }),
  auto_advance: input.bool({ default: false }),
};
const saveSequence = (sequenceId: ReturnType<typeof inp> | ReturnType<typeof c.int>) =>
  s.function.run({
    fn: saveTimerSequenceFn,
    input: {
      user_id: auth("id"),
      sequence_id: sequenceId,
      name: inp("name"),
      steps: inp("steps"),
      auto_advance: inp("auto_advance"),
    },
    as: "sequence",
  });

export const listSequences = query({
  name: "timer_sequences",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "The caller's saved custom timers, oldest first",
  stack: [
    s.db.query({
      table: timerSequences,
      where: expr(col("user_id"), "=", auth("id")),
      sort: [{ sortBy: "id", dir: "asc" }],
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createSequence = query({
  name: "timer_sequences",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: sequenceInput,
  stack: [saveSequence(c.int(0))],
  response: ref("sequence"),
});

export const updateSequence = query({
  name: "timer_sequences/{sequence_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: { sequence_id: input.int({ required: true }), ...sequenceInput },
  stack: [saveSequence(inp("sequence_id"))],
  response: ref("sequence"),
});

export const deleteSequence = query({
  name: "timer_sequences/{sequence_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { sequence_id: input.int({ required: true }) },
  stack: [
    s.function.run({
      fn: deleteTimerSequenceFn,
      input: { user_id: auth("id"), sequence_id: inp("sequence_id") },
      as: "result",
    }),
  ],
  response: { deleted: c.bool(true) },
});

export const timerQueries = [listSequences, createSequence, updateSequence, deleteSequence];
