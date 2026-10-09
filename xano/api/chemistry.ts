import { query, input, s, c, inp, ref, auth, expr, col, guard } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { chemistryBatches, BATCH_KINDS } from "../tables/user-data.js";
import { labApi } from "./group.js";

const batchInput = {
  chemical: input.text({ required: true, methods: ["trim"] }),
  kind: input.enum(BATCH_KINDS, { default: "other" }),
  developer_id: input.int({ default: 0 }),
  mixed_at: input.timestamp(),
  volume_ml: input.int({ default: 1000 }),
  rolls_processed: input.int({ default: 0 }),
  capacity_rolls: input.int({ default: 0 }),
  shelf_life_days: input.int({ default: 0 }),
  time_comp_pct_per_roll: input.decimal({ default: 0 }),
  notes: input.text(),
  retired: input.bool({ default: false }),
};
const batchRow = {
  chemical: inp("chemical"),
  kind: inp("kind"),
  developer_id: inp("developer_id"),
  mixed_at: ref("mixed_at"),
  volume_ml: inp("volume_ml"),
  rolls_processed: inp("rolls_processed"),
  capacity_rolls: inp("capacity_rolls"),
  shelf_life_days: inp("shelf_life_days"),
  time_comp_pct_per_roll: inp("time_comp_pct_per_roll"),
  notes: inp("notes"),
  retired: inp("retired"),
};
const defaultMixedAt = () =>
  [
    s.set_var("mixed_at", inp("mixed_at")),
    s.conditional({ when: expr(ref("mixed_at"), "=", c.null()), then: [s.update_var("mixed_at", c.now())] }),
  ] as const;

// Age in days, as an expression over the mapped row.
const AGE = "(($var.now - $this.mixed_at) / 86400000)";
const SHELF_OVER = (k: number) => `($this.shelf_life_days > 0 && ${AGE} >= $this.shelf_life_days * ${k})`;
const ROLLS_OVER = (k: number) => `($this.capacity_rolls > 0 && $this.rolls_processed >= $this.capacity_rolls * ${k})`;

/** Warn at 80% of capacity or shelf life; exhausted at 100%. */
export const WARN_AT = 0.8;

export const listBatches = query({
  name: "chemistry_batches",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "The caller's mixed batches with age, capacity use, time compensation and a status",
  input: { include_retired: input.bool({ default: false }) },
  stack: [
    s.db.query({
      table: chemistryBatches,
      where: expr(col("user_id"), "=", auth("id")),
      sort: [{ sortBy: "mixed_at", dir: "desc" }],
      as: "rows",
    }),
    s.conditional({
      when: expr(inp("include_retired"), "=", c.bool(false)),
      then: [s.array.filter({ expr: ref("rows"), if: expr(ref("$this.retired"), "=", c.bool(false)), as: "rows" })],
    }),
    s.set_var("now", c.now()),
    s.array.map({
      source: ref("rows"),
      as: "batches",
      transform: {
        id: ref("$this.id"),
        created_at: ref("$this.created_at"),
        chemical: ref("$this.chemical"),
        kind: ref("$this.kind"),
        developer_id: ref("$this.developer_id"),
        mixed_at: ref("$this.mixed_at"),
        volume_ml: ref("$this.volume_ml"),
        rolls_processed: ref("$this.rolls_processed"),
        capacity_rolls: ref("$this.capacity_rolls"),
        shelf_life_days: ref("$this.shelf_life_days"),
        time_comp_pct_per_roll: ref("$this.time_comp_pct_per_roll"),
        notes: ref("$this.notes"),
        retired: ref("$this.retired"),
        age_days: c.expression(`${AGE}|floor`),
        days_left: c.expression(`$this.shelf_life_days > 0 ? ($this.shelf_life_days - (${AGE}|floor)) : null`),
        capacity_pct: c.expression(
          "$this.capacity_rolls > 0 ? ((100 * $this.rolls_processed / $this.capacity_rolls)|round:0) : null",
        ),
        time_comp_pct: c.expression("$this.rolls_processed * $this.time_comp_pct_per_roll"),
        status: c.expression(
          `(${SHELF_OVER(1)} || ${ROLLS_OVER(1)}) ? "exhausted" : ((${SHELF_OVER(WARN_AT)} || ${ROLLS_OVER(WARN_AT)}) ? "warning" : "ok")`,
        ),
      },
    }),
  ],
  response: ref("batches"),
});

export const createBatch = query({
  name: "chemistry_batches",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: batchInput,
  stack: [
    ...defaultMixedAt(),
    s.db.add({ table: chemistryBatches, row: { ...batchRow, user_id: auth("id") }, as: "batch" }),
  ],
  response: ref("batch"),
});

export const updateBatch = query({
  name: "chemistry_batches/{batch_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: { batch_id: input.int({ required: true }), ...batchInput },
  stack: [
    s.db.get({ table: chemistryBatches, fieldValue: inp("batch_id"), as: "batch" }),
    ...guard.owner("batch", "user_id", { message: "Batch not found.", errorType: "notfound" }),
    ...defaultMixedAt(),
    s.db.edit({ table: chemistryBatches, fieldValue: inp("batch_id"), row: batchRow, as: "batch" }),
  ],
  response: ref("batch"),
});

export const useBatch = query({
  name: "chemistry_batches/{batch_id}/use",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  description: "Count rolls processed through a batch (negative to correct a mistake)",
  input: { batch_id: input.int({ required: true }), rolls: input.int({ default: 1 }) },
  stack: [
    s.db.increment({
      table: chemistryBatches,
      where: [expr(col("id"), "=", inp("batch_id")), expr(col("user_id"), "=", auth("id"))],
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
  ],
  response: ref("batch"),
});

export const deleteBatch = query({
  name: "chemistry_batches/{batch_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { batch_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: chemistryBatches, fieldValue: inp("batch_id"), as: "batch" }),
    ...guard.owner("batch", "user_id", { message: "Batch not found.", errorType: "notfound" }),
    s.db.del({ table: chemistryBatches, fieldValue: inp("batch_id") }),
  ],
  response: { deleted: c.bool(true) },
});

export const chemistryQueries = [listBatches, createBatch, updateBatch, useBatch, deleteBatch];
