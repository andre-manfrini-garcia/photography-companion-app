import { Check, ChevronLeft, Pause, Play, Plus, Minus, SkipForward, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mmss, round } from "@/lib/format";
import {
  agitation,
  elapsedSec,
  remainingSec,
  timerActions,
  useTimerDriver,
  type TimerState,
} from "@/lib/timer";
import { unlockAudio } from "@/lib/cues";

/**
 * Full-width step timer: one huge countdown, the agitation call-out, and
 * glove-sized controls. Used by the dev timer and the enlarger timer.
 */
export function RunTimer({
  state,
  setState,
  opts,
  precise = false,
  addSteps = [15, 30, 60],
  readyHint = "Pour in, then tap Start.",
}: {
  state: TimerState;
  setState: (t: TimerState) => void;
  opts: { sound: boolean; vibration: boolean; keepAwake: boolean };
  /** Show tenths (enlarger exposures) instead of m:ss. */
  precise?: boolean;
  addSteps?: number[];
  /** Shown while a step waits for Start after the previous one ended. */
  readyHint?: string;
}) {
  const now = useTimerDriver(state, setState, opts);
  const step = state.steps[state.index];
  const done = state.phase === "done";
  const running = state.phase === "running";
  const rem = remainingSec(state, now);
  const el = elapsedSec(state, now);
  const ag = step && !done ? agitation(step, el) : { active: false, next: null };
  const showAgitation = step && (step.agitation_initial_sec !== 0 || step.agitation_interval_sec > 0);
  const next = state.steps[state.index + 1];

  const display = (sec: number) => (precise ? `${round(Math.max(0, sec), 1).toFixed(1)} s` : mmss(Math.max(0, Math.ceil(sec))));

  return (
    <div className="grid gap-4">
      <div className="flex gap-1.5" aria-label={`Step ${state.index + 1} of ${state.steps.length}`}>
        {state.steps.map((s, i) => (
          <div
            key={s.key + i}
            className={cn(
              "h-2 flex-1 rounded-full",
              i < state.index || done ? "bg-foreground" : i === state.index ? "bg-muted-foreground" : "bg-muted",
            )}
          />
        ))}
      </div>

      <div className="border-border rounded-2xl border p-5 text-center">
        <div className="text-muted-foreground text-sm font-medium tracking-wide uppercase">
          {done ? "Finished" : `Step ${state.index + 1} / ${state.steps.length}`}
        </div>
        <div className="mt-1 text-3xl font-bold tracking-tight uppercase">{done ? "All steps done" : step?.name}</div>
        {!done && (
          <div
            className="my-3 font-mono text-[clamp(4.5rem,24vw,9rem)] leading-none font-bold tabular-nums"
            aria-live="off"
            role="timer"
          >
            {display(rem)}
          </div>
        )}
        {!done && showAgitation && (
          <div
            className={cn(
              "mx-auto flex min-h-14 max-w-xs items-center justify-center gap-2 rounded-xl border-2 px-4 text-xl font-bold uppercase",
              ag.active && running ? "border-foreground bg-primary text-primary-foreground" : "border-border text-muted-foreground",
            )}
          >
            <Waves className="size-6" />
            {ag.active ? (step.agitation_initial_sec < 0 ? "Agitate continuously" : "Agitate") : "Rest"}
            {ag.next !== null && running && <span className="font-mono text-base tabular-nums">{Math.ceil(ag.next)}s</span>}
          </div>
        )}
        {!done && state.phase === "ready" && state.index > 0 && (
          <p className="text-muted-foreground mt-3 text-sm">{readyHint}</p>
        )}
      </div>

      {!done && (
        <div className="grid grid-cols-[1fr_2fr_1fr] gap-3">
          <Button
            variant="outline"
            className="h-16"
            onClick={() => setState(timerActions.back(state))}
            aria-label="Restart step / previous step"
          >
            <ChevronLeft className="size-7" />
          </Button>
          {running ? (
            <Button className="h-16 text-xl" onClick={() => setState(timerActions.pause(state))}>
              <Pause className="size-7" /> Pause
            </Button>
          ) : (
            <Button
              className="h-16 text-xl"
              onClick={() => {
                unlockAudio();
                setState(timerActions.start(state));
              }}
            >
              <Play className="size-7" /> {state.phase === "paused" ? "Resume" : "Start"}
            </Button>
          )}
          <Button variant="outline" className="h-16" onClick={() => setState(timerActions.skip(state))} aria-label="Skip step">
            <SkipForward className="size-7" />
          </Button>
        </div>
      )}

      {!done && (
        <div className="grid grid-cols-4 gap-2">
          <Button
            variant="outline"
            className="h-12"
            aria-label={`Remove ${addSteps[0]} seconds`}
            onClick={() => setState(timerActions.addTime(state, -addSteps[0]!))}
          >
            <Minus /> {addSteps[0]}s
          </Button>
          {addSteps.map((s) => (
            <Button
              key={s}
              variant="outline"
              className="h-12"
              aria-label={`Add ${s} seconds`}
              onClick={() => setState(timerActions.addTime(state, s))}
            >
              <Plus /> {s >= 60 ? `${s / 60}m` : `${s}s`}
            </Button>
          ))}
        </div>
      )}

      {!done && next && (
        <p className="text-muted-foreground text-center text-sm">
          Next: <span className="text-foreground font-medium">{next.name}</span> · {display(state.plannedSec[state.index + 1] ?? 0)}
        </p>
      )}

      <ol className="border-border divide-border divide-y rounded-lg border text-sm">
        {state.steps.map((s, i) => (
          <li key={s.key + i} className={cn("flex items-center justify-between px-3 py-2", i === state.index && !done && "font-semibold")}>
            <span className="flex items-center gap-2">
              {(i < state.index || done) && <Check className="size-4" />}
              {s.name}
            </span>
            <span className="text-muted-foreground font-mono tabular-nums">
              {i < state.index || done ? display(state.actualSec[i] ?? 0) : display(state.plannedSec[i] ?? 0)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
