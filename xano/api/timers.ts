import { query, input, s, c, inp, ref, auth, expr, col, guard } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { timerSequences } from "../tables/user-data.js";
import { cleanTimerStepsFn, isTrue } from "../functions/timers.js";
import { labApi } from "./group.js";

const sequenceInput = {
  name: input.text({ required: true, methods: ["trim"] }),
  steps: input.json({ required: true }),
  auto_advance: input.bool({ default: false }),
};
const checkSequence = () =>
  [
    s.precondition({
      expr: isTrue("($input.name|strlen) > 0 && ($input.name|strlen) <= 60"),
      error_type: "inputerror",
      error: c.text("Give the timer a name of up to 60 characters."),
    }),
    s.function.run({ fn: cleanTimerStepsFn, input: { steps: inp("steps") }, as: "steps" }),
  ] as const;
const sequenceRow = { name: inp("name"), steps: ref("steps"), auto_advance: inp("auto_advance") };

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
  stack: [
    ...checkSequence(),
    s.db.add({ table: timerSequences, row: { ...sequenceRow, user_id: auth("id") }, as: "sequence" }),
  ],
  response: ref("sequence"),
});

export const updateSequence = query({
  name: "timer_sequences/{sequence_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: { sequence_id: input.int({ required: true }), ...sequenceInput },
  stack: [
    s.db.get({ table: timerSequences, fieldValue: inp("sequence_id"), as: "sequence" }),
    ...guard.owner("sequence", "user_id", { message: "Timer not found.", errorType: "notfound" }),
    ...checkSequence(),
    s.db.edit({ table: timerSequences, fieldValue: inp("sequence_id"), row: sequenceRow, as: "sequence" }),
  ],
  response: ref("sequence"),
});

export const deleteSequence = query({
  name: "timer_sequences/{sequence_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { sequence_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: timerSequences, fieldValue: inp("sequence_id"), as: "sequence" }),
    ...guard.owner("sequence", "user_id", { message: "Timer not found.", errorType: "notfound" }),
    s.db.del({ table: timerSequences, fieldValue: inp("sequence_id") }),
  ],
  response: { deleted: c.bool(true) },
});

export const timerQueries = [listSequences, createSequence, updateSequence, deleteSequence];
