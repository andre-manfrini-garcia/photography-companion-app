import { defineFunction, input, s, c, inp, ref, expr, withFilters, fl, expect, resp } from "@xano/sdk";

/**
 * Circle of confusion per format: the frame diagonal / 1500 (mm), rounded.
 */
export const COC_BY_FORMAT = {
  "35mm": 0.029,
  "645": 0.047,
  "6x6": 0.053,
  "6x7": 0.059,
  "4x5": 0.1,
} as const;

/**
 * Depth of field (thin-lens, hyperfocal form). All maths in millimetres.
 * far_m / total_m are null when the far limit is at infinity.
 */
export const calcDofFn = defineFunction({
  name: "calc_dof",
  description: "Near/far limits, total depth of field and hyperfocal distance",
  input: {
    focal_mm: input.decimal({ required: true }),
    aperture: input.decimal({ required: true }),
    distance_m: input.decimal({ required: true }),
    format: input.enum(["35mm", "645", "6x6", "6x7", "4x5"], { default: "35mm" }),
    coc_mm: input.decimal({ description: "Override the circle of confusion; 0 = use the format default" }),
  },
  stack: [
    s.precondition({
      expr: expr(inp("focal_mm"), ">", c.decimal(0)),
      error_type: "inputerror",
      error: c.text("Focal length must be greater than 0."),
    }),
    s.precondition({
      expr: expr(inp("aperture"), ">", c.decimal(0)),
      error_type: "inputerror",
      error: c.text("Aperture must be greater than 0."),
    }),
    s.precondition({
      expr: expr(inp("distance_m"), ">", c.decimal(0)),
      error_type: "inputerror",
      error: c.text("Subject distance must be greater than 0."),
    }),
    s.set_var("coc_table", c.obj({ ...COC_BY_FORMAT })),
    s.set_var("coc", withFilters(ref("coc_table"), fl.get(inp("format"), c.decimal(0.029)))),
    s.conditional({
      when: expr(inp("coc_mm"), ">", c.decimal(0)),
      then: [s.update_var("coc", inp("coc_mm"))],
    }),
    s.set_var("s_mm", c.expression("$input.distance_m * 1000")),
    s.set_var(
      "h_mm",
      c.expression("($input.focal_mm * $input.focal_mm) / ($input.aperture * $var.coc) + $input.focal_mm"),
    ),
    s.set_var(
      "near_mm",
      c.expression("$var.s_mm * ($var.h_mm - $input.focal_mm) / ($var.h_mm + $var.s_mm - 2 * $input.focal_mm)"),
    ),
    s.set_var("far_m", c.null()),
    s.set_var("total_m", c.null()),
    s.conditional({
      when: expr(ref("s_mm"), "<", ref("h_mm")),
      then: [
        s.update_var(
          "far_m",
          c.expression("($var.s_mm * ($var.h_mm - $input.focal_mm) / ($var.h_mm - $var.s_mm)) / 1000"),
        ),
        s.update_var("total_m", c.expression("$var.far_m - $var.near_mm / 1000")),
      ],
    }),
  ],
  response: {
    near_m: c.expression("$var.near_mm / 1000"),
    far_m: ref("far_m"),
    total_m: ref("total_m"),
    far_is_infinity: c.expression("$var.far_m == null"),
    hyperfocal_m: c.expression("$var.h_mm / 1000"),
    coc_mm: ref("coc"),
  },
  tests: [
    {
      name: "50mm f8 at 3m on 35mm",
      input: {
        focal_mm: c.decimal(50),
        aperture: c.decimal(8),
        distance_m: c.decimal(3),
        format: c.text("35mm"),
      },
      expect: [
        // H = 2500/(8*0.029) + 50 = 10825.9mm
        expect.to_be_within(resp("hyperfocal_m"), c.decimal(10.8), c.decimal(10.85)),
        expect.to_be_within(resp("near_m"), c.decimal(2.34), c.decimal(2.36)),
        expect.to_be_within(resp("far_m"), c.decimal(4.12), c.decimal(4.14)),
        expect.to_be_false(resp("far_is_infinity")),
      ],
    },
    {
      name: "beyond hyperfocal is infinite",
      input: {
        focal_mm: c.decimal(28),
        aperture: c.decimal(16),
        distance_m: c.decimal(10),
        format: c.text("35mm"),
      },
      expect: [expect.to_be_null(resp("far_m")), expect.to_be_true(resp("far_is_infinity"))],
    },
    {
      name: "coc override",
      input: {
        focal_mm: c.decimal(150),
        aperture: c.decimal(22),
        distance_m: c.decimal(5),
        format: c.text("4x5"),
        coc_mm: c.decimal(0.15),
      },
      expect: [expect.to_equal(resp("coc_mm"), c.decimal(0.15))],
    },
    {
      name: "rejects zero aperture",
      input: { focal_mm: c.decimal(50), aperture: c.decimal(0), distance_m: c.decimal(3) },
      expect: [expect.to_throw(c.text("Aperture"))],
    },
  ],
});

const LN2 = "0.6931471805599453";

/**
 * Reciprocity failure correction. Two answers:
 * - formula: Schwarzschild, corrected = threshold * (metered / threshold) ^ p above the threshold;
 * - table: log-log interpolation through the manufacturer's points (extrapolating
 *   the last segment past the end), null when the film has no table.
 */
export const calcReciprocityFn = defineFunction({
  name: "calc_reciprocity",
  description: "Corrected exposure for a metered time, by formula and by manufacturer table",
  input: {
    metered_sec: input.decimal({ required: true }),
    p: input.decimal({ default: 1.3 }),
    threshold_sec: input.decimal({ default: 1 }),
    table: input.json({ description: "[{ metered, corrected }] ascending" }),
  },
  stack: [
    s.precondition({
      expr: expr(inp("metered_sec"), ">", c.decimal(0)),
      error_type: "inputerror",
      error: c.text("Metered time must be greater than 0."),
    }),
    s.precondition({
      expr: expr(inp("p"), ">=", c.decimal(1)),
      error_type: "inputerror",
      error: c.text("The reciprocity exponent must be 1 or more."),
    }),
    s.set_var("formula_sec", inp("metered_sec")),
    s.conditional({
      when: expr(inp("metered_sec"), ">", inp("threshold_sec")),
      then: [
        s.set_var("ratio", c.expression("$input.metered_sec / $input.threshold_sec")),
        s.update_var("formula_sec", c.expression("$input.threshold_sec * ($var.ratio|pow:$input.p)")),
      ],
    }),

    s.set_var("table_sec", c.null()),
    s.set_var("points", withFilters(inp("table"), fl.safe_array())),
    s.set_var("n", withFilters(ref("points"), fl.count())),
    s.conditional({
      when: expr(ref("n"), ">=", c.int(2)),
      then: [
        s.set_var("prev", c.null()),
        s.set_var("prev2", c.null()),
        s.set_var("seg_lo", c.null()),
        s.set_var("seg_hi", c.null()),
        s.foreach({
          as: "pt",
          list: ref("points"),
          body: [
            s.conditional({
              when: [
                expr(ref("seg_hi"), "=", c.null()),
                expr(ref("prev"), "!=", c.null()),
                expr(inp("metered_sec"), "<=", ref("pt.metered")),
              ],
              then: [s.update_var("seg_lo", ref("prev")), s.update_var("seg_hi", ref("pt"))],
            }),
            s.update_var("prev2", ref("prev")),
            s.update_var("prev", ref("pt")),
          ],
        }),
        // Past the last point: extrapolate the final segment.
        s.conditional({
          when: expr(ref("seg_hi"), "=", c.null()),
          then: [s.update_var("seg_lo", ref("prev2")), s.update_var("seg_hi", ref("prev"))],
        }),
        s.set_var("ln_m0", withFilters(ref("seg_lo.metered"), fl.ln())),
        s.set_var("ln_m1", withFilters(ref("seg_hi.metered"), fl.ln())),
        s.set_var("ln_c0", withFilters(ref("seg_lo.corrected"), fl.ln())),
        s.set_var("ln_c1", withFilters(ref("seg_hi.corrected"), fl.ln())),
        s.set_var("ln_t", withFilters(inp("metered_sec"), fl.ln())),
        s.set_var(
          "ln_out",
          c.expression(
            "$var.ln_c0 + ($var.ln_c1 - $var.ln_c0) * ($var.ln_t - $var.ln_m0) / ($var.ln_m1 - $var.ln_m0)",
          ),
        ),
        s.update_var("table_sec", withFilters(ref("ln_out"), fl.exp())),
      ],
    }),
  ],
  response: {
    metered_sec: inp("metered_sec"),
    formula_sec: ref("formula_sec"),
    formula_stops: c.expression(`(($var.formula_sec / $input.metered_sec)|ln) / ${LN2}`),
    table_sec: ref("table_sec"),
  },
  tests: [
    {
      name: "hp5 30s",
      input: { metered_sec: c.decimal(30), p: c.decimal(1.31), threshold_sec: c.decimal(1) },
      // 30^1.31 = 86.5
      expect: [
        expect.to_be_within(resp("formula_sec"), c.decimal(86), c.decimal(87)),
        expect.to_be_null(resp("table_sec")),
      ],
    },
    {
      name: "below threshold unchanged",
      input: { metered_sec: c.decimal(0.5), p: c.decimal(1.31), threshold_sec: c.decimal(1) },
      expect: [expect.to_equal(resp("formula_sec"), c.decimal(0.5))],
    },
    {
      name: "tri-x table exact point",
      input: {
        metered_sec: c.decimal(10),
        p: c.decimal(1.54),
        table: c.array([
          { metered: 0.1, corrected: 0.1 },
          { metered: 1, corrected: 2 },
          { metered: 10, corrected: 50 },
          { metered: 100, corrected: 1200 },
        ]),
      },
      expect: [expect.to_be_within(resp("table_sec"), c.decimal(49.9), c.decimal(50.1))],
    },
    {
      name: "tri-x table extrapolates",
      input: {
        metered_sec: c.decimal(200),
        p: c.decimal(1.54),
        table: c.array([
          { metered: 1, corrected: 2 },
          { metered: 10, corrected: 50 },
          { metered: 100, corrected: 1200 },
        ]),
      },
      // slope log(24)/log(10) = 1.380 → 1200 * 2^1.380 = 3122
      expect: [expect.to_be_within(resp("table_sec"), c.decimal(3100), c.decimal(3150))],
    },
  ],
});

/**
 * Developer time for the conditions on the day:
 * - temperature: ×0.91 per °C above the recipe (B&W), ×0.89 for C-41/E-6;
 * - push/pull: ×1.3 per stop pushed, ×0.8 per stop pulled, from recipe EI to shot EI;
 * - extra_pct: a reused batch's time compensation.
 * The frontend mirrors this in `frontend/src/lib/calc.ts` so setup works offline.
 */
export const calcDevTimeFn = defineFunction({
  name: "calc_dev_time",
  description: "Adjust a recipe's developer time for temperature, push/pull and batch use",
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
    s.precondition({
      expr: expr(inp("base_time_sec"), ">", c.int(0)),
      error_type: "inputerror",
      error: c.text("Base time must be greater than 0."),
    }),
    s.set_var("warnings", c.array([])),
    s.set_var("rate", c.decimal(0.91)),
    s.conditional({
      when: expr(inp("process"), "!=", c.text("bw")),
      then: [s.update_var("rate", c.decimal(0.89))],
    }),
    s.set_var("dt", c.expression("$input.actual_temp_c - $input.recipe_temp_c")),
    s.set_var("temp_factor", c.expression("$var.rate|pow:$var.dt")),
    s.set_var("stops", c.decimal(0)),
    s.conditional({
      when: [expr(inp("recipe_ei"), ">", c.int(0)), expr(inp("target_ei"), ">", c.int(0))],
      then: [s.update_var("stops", c.expression(`(($input.target_ei / $input.recipe_ei)|ln) / ${LN2}`))],
    }),
    s.set_var("push_factor", c.expression("1.3|pow:$var.stops")),
    s.conditional({
      when: expr(ref("stops"), "<", c.decimal(0)),
      then: [s.update_var("push_factor", c.expression("1.25|pow:$var.stops"))],
    }),
    s.set_var(
      "adjusted",
      c.expression(
        "($input.base_time_sec * $var.temp_factor * $var.push_factor * (1 + $input.extra_pct / 100))|round:0",
      ),
    ),
    s.conditional({
      when: expr(inp("process"), "=", c.text("bw")),
      then: [
        s.conditional({
          when: expr(inp("actual_temp_c"), "<", c.decimal(18)),
          then: [s.array.push({ name: "warnings", value: c.text("Below 18 °C development becomes sluggish and uneven.") })],
        }),
        s.conditional({
          when: expr(inp("actual_temp_c"), ">", c.decimal(24)),
          then: [s.array.push({ name: "warnings", value: c.text("Above 24 °C expect grain and fog; short times risk uneven development.") })],
        }),
      ],
      else: [
        s.conditional({
          when: expr(withFilters(ref("dt"), fl.abs()), ">", c.decimal(0.3)),
          then: [s.array.push({ name: "warnings", value: c.text("Colour development wants the recipe temperature within ±0.3 °C; compensation is approximate.") })],
        }),
      ],
    }),
    s.conditional({
      when: expr(withFilters(ref("stops"), fl.abs()), ">", c.decimal(2.1)),
      then: [s.array.push({ name: "warnings", value: c.text("More than 2 stops of push/pull: run a test roll.") })],
    }),
  ],
  response: {
    adjusted_time_sec: ref("adjusted"),
    temp_factor: ref("temp_factor"),
    push_stops: ref("stops"),
    push_factor: ref("push_factor"),
    warnings: ref("warnings"),
  },
  tests: [
    {
      name: "no change at recipe conditions",
      input: { base_time_sec: c.int(600), recipe_temp_c: c.decimal(20), actual_temp_c: c.decimal(20) },
      expect: [expect.to_equal(resp("adjusted_time_sec"), c.int(600))],
    },
    {
      name: "warmer is shorter",
      input: { base_time_sec: c.int(600), recipe_temp_c: c.decimal(20), actual_temp_c: c.decimal(22) },
      // 600 * 0.91^2 = 496.9
      expect: [expect.to_equal(resp("adjusted_time_sec"), c.int(497))],
    },
    {
      name: "push one stop",
      input: { base_time_sec: c.int(600), recipe_ei: c.int(400), target_ei: c.int(800) },
      expect: [
        expect.to_equal(resp("adjusted_time_sec"), c.int(780)),
        expect.to_be_within(resp("push_stops"), c.decimal(0.99), c.decimal(1.01)),
      ],
    },
    {
      name: "pull one stop",
      input: { base_time_sec: c.int(600), recipe_ei: c.int(400), target_ei: c.int(200) },
      expect: [expect.to_equal(resp("adjusted_time_sec"), c.int(480))],
    },
    {
      name: "colour temperature warning",
      input: {
        base_time_sec: c.int(210),
        recipe_temp_c: c.decimal(39),
        actual_temp_c: c.decimal(37),
        process: c.text("c41"),
      },
      expect: [expect.to_contain(resp("warnings"), c.text("Colour development wants the recipe temperature within ±0.3 °C; compensation is approximate."))],
    },
  ],
});
