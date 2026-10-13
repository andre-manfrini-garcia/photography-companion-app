/**
 * Multi-step process timer. Time is derived from wall-clock stamps rather than
 * counted ticks, so a throttled background tab or a locked phone never drifts.
 * The state is plain JSON: the Develop page persists it, so a reload mid-dev
 * resumes where it was.
 */
import { useEffect, useRef, useState } from "react";
import type { TemplateStep } from "@/lib/api";
import { cue, keepAwake } from "@/lib/cues";

/** Where each kind of timer keeps its state, and the screen that runs it. */
export const DEV_RUN_KEY = "lab.activeRun";
export const CUSTOM_TIMER_KEY = "lab.customTimer";
const PERSISTED = [
  { key: DEV_RUN_KEY, path: "develop/run" },
  { key: CUSTOM_TIMER_KEY, path: "timer" },
] as const;

/** The running or paused timer, if any, read from where its screen persisted it. */
export function runningTimer(): { timer: TimerState; path: string } | null {
  for (const { key, path } of PERSISTED) {
    try {
      const timer = (JSON.parse(localStorage.getItem(key) ?? "null") as { timer?: TimerState } | null)?.timer;
      if (timer && (timer.phase === "running" || timer.phase === "paused")) return { timer, path };
    } catch {
      // unreadable: ignore
    }
  }
  return null;
}

export type TimerPhase = "ready" | "running" | "paused" | "done";

export type TimerState = {
  steps: TemplateStep[];
  index: number;
  phase: TimerPhase;
  /** Time already run in the current step, excluding the live run. */
  elapsedMs: number;
  /** Wall-clock start of the live run, or null when not running. */
  runStartedAt: number | null;
  /** Planned seconds per step, including time added on the fly. */
  plannedSec: number[];
  /** Seconds actually run per step (filled when a step ends). */
  actualSec: number[];
  /** Start the next step as soon as one ends, instead of waiting for Start. */
  autoAdvance?: boolean;
};

export function newTimer(steps: TemplateStep[], autoAdvance = false): TimerState {
  return {
    autoAdvance,
    steps,
    index: 0,
    phase: "ready",
    elapsedMs: 0,
    runStartedAt: null,
    plannedSec: steps.map((s) => s.duration_sec),
    actualSec: steps.map(() => 0),
  };
}

export function elapsedSec(t: TimerState, now = Date.now()) {
  // `now` may be a tick older than a run that just started: never count backwards.
  const live = t.runStartedAt ? Math.max(0, now - t.runStartedAt) : 0;
  return (t.elapsedMs + live) / 1000;
}

export function remainingSec(t: TimerState, now = Date.now()) {
  return (t.plannedSec[t.index] ?? 0) - elapsedSec(t, now);
}

/** Whether the step's agitation scheme says "agitate now", and seconds until the next change. */
export function agitation(step: TemplateStep, elapsed: number): { active: boolean; next: number | null } {
  const { agitation_initial_sec: initial, agitation_interval_sec: every, agitation_duration_sec: dur } = step;
  if (initial < 0) return { active: true, next: null };
  if (elapsed < initial) return { active: true, next: initial - elapsed };
  if (every <= 0 || dur <= 0) return { active: false, next: null };
  const k = Math.floor(elapsed / every);
  const inWindow = k >= 1 && elapsed < k * every + dur;
  if (inWindow) return { active: true, next: k * every + dur - elapsed };
  return { active: false, next: (k + 1) * every - elapsed };
}

function finishStep(t: TimerState, now: number): TimerState {
  const actual = [...t.actualSec];
  actual[t.index] = Math.round(elapsedSec(t, now) * 10) / 10;
  const last = t.index >= t.steps.length - 1;
  const roll = !last && !!t.autoAdvance;
  return {
    ...t,
    actualSec: actual,
    index: last ? t.index : t.index + 1,
    phase: last ? "done" : roll ? "running" : "ready",
    elapsedMs: 0,
    runStartedAt: roll ? now : null,
  };
}

export const timerActions = {
  start: (t: TimerState): TimerState =>
    t.phase === "running" || t.phase === "done" ? t : { ...t, phase: "running", runStartedAt: Date.now() },
  pause: (t: TimerState): TimerState =>
    t.phase !== "running"
      ? t
      : { ...t, phase: "paused", elapsedMs: t.elapsedMs + (Date.now() - (t.runStartedAt ?? Date.now())), runStartedAt: null },
  addTime: (t: TimerState, sec: number): TimerState => {
    const planned = [...t.plannedSec];
    planned[t.index] = Math.max(1, (planned[t.index] ?? 0) + sec);
    return { ...t, plannedSec: planned };
  },
  skip: (t: TimerState): TimerState => (t.phase === "done" ? t : finishStep(t, Date.now())),
  /** Back to the start of the previous step (or restart this one if nothing has run). */
  back: (t: TimerState): TimerState => {
    const hasRun = elapsedSec(t) > 1;
    const index = hasRun || t.index === 0 ? t.index : t.index - 1;
    return { ...t, index, phase: "ready", elapsedMs: 0, runStartedAt: null };
  },
};

/**
 * Drives a TimerState: ticks while running, fires cues on agitation changes,
 * the last three seconds and the end of a step, and holds the wake lock.
 */
export function useTimerDriver(
  state: TimerState,
  setState: (next: TimerState) => void,
  opts: { sound: boolean; vibration: boolean; keepAwake: boolean },
) {
  const [now, setNow] = useState(Date.now());
  const lastAgitating = useRef<boolean | null>(null);
  const lastCountdown = useRef<number | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const stateRef = useRef(state);
  stateRef.current = state;

  const running = state.phase === "running";

  useEffect(() => {
    keepAwake(running && opts.keepAwake);
    return () => keepAwake(false);
  }, [running, opts.keepAwake]);

  useEffect(() => {
    lastAgitating.current = null;
    lastCountdown.current = null;
  }, [state.index]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const t = stateRef.current;
      const n = Date.now();
      setNow(n);
      const step = t.steps[t.index];
      if (!step) return;
      const rem = remainingSec(t, n);
      if (rem <= 0) {
        const next = finishStep(t, n);
        cue(next.phase === "done" ? "all_done" : "step_done", optsRef.current);
        setState(next);
        return;
      }
      const ag = agitation(step, elapsedSec(t, n)).active;
      if (lastAgitating.current !== null && ag !== lastAgitating.current) {
        cue(ag ? "agitate" : "agitate_end", optsRef.current);
      }
      lastAgitating.current = ag;
      const whole = Math.ceil(rem);
      if (whole <= 3 && whole !== lastCountdown.current) {
        lastCountdown.current = whole;
        cue("countdown", optsRef.current);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [running, setState]);

  return now;
}
