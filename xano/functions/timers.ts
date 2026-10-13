import { defineFunction, input, s, c, inp, ref, expr, withFilters, fl, expect, resp } from "@xano/sdk";

/** Most steps one timer may hold, and the longest step (a day). */
export const MAX_TIMER_STEPS = 30;
export const MAX_STEP_SEC = 86400;

/** A boolean expression as a condition. */
export const isTrue = (source: string) => expr(c.expression(source), "=", c.bool(true));

const field = (key: string, fallback: ReturnType<typeof c.text> | ReturnType<typeof c.int>) =>
  withFilters(ref("$this"), fl.get(c.text(key), fallback));

/**
 * Checks and tidies the steps of a custom timer: keeps only the known keys,
 * coerces them to the right types, and refuses an empty list, too many steps,
 * a nameless step or a duration outside 1 s .. 24 h.
 */
export const cleanTimerStepsFn = defineFunction({
  name: "clean_timer_steps",
  description: "Validate and normalise a custom timer's steps",
  input: { steps: input.json({ required: true }) },
  stack: [
    s.precondition({
      expr: isTrue("($input.steps|is_array) && ($input.steps|count) > 0"),
      error_type: "inputerror",
      error: c.text("A timer needs at least one step."),
    }),
    s.precondition({
      expr: isTrue(`($input.steps|count) <= ${MAX_TIMER_STEPS}`),
      error_type: "inputerror",
      error: c.text(`A timer can have at most ${MAX_TIMER_STEPS} steps.`),
    }),
    s.array.map({
      source: inp("steps"),
      as: "clean",
      transform: {
        key: withFilters(field("key", c.text("")), fl.to_text()),
        name: withFilters(field("name", c.text("")), fl.to_text(), fl.trim()),
        duration_sec: withFilters(field("duration_sec", c.int(0)), fl.to_int()),
        agitation_initial_sec: withFilters(field("agitation_initial_sec", c.int(0)), fl.to_int()),
        agitation_interval_sec: withFilters(field("agitation_interval_sec", c.int(0)), fl.to_int()),
        agitation_duration_sec: withFilters(field("agitation_duration_sec", c.int(0)), fl.to_int()),
        is_dev: c.bool(false),
      },
    }),
    s.array.filter({
      expr: ref("clean"),
      if: isTrue(
        `($this.name|strlen) < 1 || ($this.name|strlen) > 60` +
          ` || $this.duration_sec < 1 || $this.duration_sec > ${MAX_STEP_SEC}` +
          " || $this.agitation_initial_sec < -1 || $this.agitation_interval_sec < 0 || $this.agitation_duration_sec < 0",
      ),
      as: "bad",
    }),
    s.precondition({
      expr: expr(withFilters(ref("bad"), fl.count()), "=", c.int(0)),
      error_type: "inputerror",
      error: c.text("Every step needs a name and a time between 1 second and 24 hours."),
    }),
  ],
  response: ref("clean"),
  tests: [
    {
      name: "keeps valid steps and drops unknown keys",
      input: {
        steps: c.array([
          { key: "a", name: " Dev ", duration_sec: 90, agitation_initial_sec: 30, agitation_interval_sec: 60, agitation_duration_sec: 10, extra: 1 },
          { key: "b", name: "Fix", duration_sec: "120" },
        ]),
      },
      expect: [
        expect.to_equal(withFilters(resp(), fl.count()), c.int(2)),
        expect.to_equal(withFilters(resp(), fl.first(), fl.get(c.text("name"), c.null())), c.text("Dev")),
        expect.to_equal(withFilters(resp(), fl.last(), fl.get(c.text("duration_sec"), c.null())), c.int(120)),
        expect.to_equal(withFilters(resp(), fl.last(), fl.get(c.text("agitation_interval_sec"), c.null())), c.int(0)),
        expect.to_be_false(withFilters(resp(), fl.first(), fl.get(c.text("is_dev"), c.null()))),
        expect.to_be_null(withFilters(resp(), fl.first(), fl.get(c.text("extra"), c.null()))),
      ],
    },
    {
      name: "rejects an empty list",
      input: { steps: c.array([]) },
      expect: [expect.to_throw(c.text("at least one step"))],
    },
    {
      name: "rejects a zero-length step",
      input: { steps: c.array([{ key: "a", name: "Stop", duration_sec: 0 }]) },
      expect: [expect.to_throw(c.text("between 1 second and 24 hours"))],
    },
    {
      name: "rejects a nameless step",
      input: { steps: c.array([{ key: "a", name: "  ", duration_sec: 30 }]) },
      expect: [expect.to_throw(c.text("needs a name"))],
    },
    {
      name: "rejects too many steps",
      input: { steps: c.array(Array.from({ length: MAX_TIMER_STEPS + 1 }, (_, i) => ({ key: `s${i}`, name: "Wash", duration_sec: 10 }))) },
      expect: [expect.to_throw(c.text("at most"))],
    },
  ],
});
