import { useState } from "react";
import { ArrowDown, ArrowUp, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AgitationFields, Empty, ErrorNote, Field, PageHeader, Section, Segmented } from "@/components/lab";
import { EditDialog } from "@/components/edit-dialog";
import { RunTimer } from "@/components/run-timer";
import { useApp, useLoad } from "@/lib/app-context";
import {
  createSequenceApi,
  deleteSequenceApi,
  listSequencesApi,
  listTemplatesApi,
  updateSequenceApi,
  type SequenceInput,
  type TemplateStep,
  type TimerSequence,
} from "@/lib/api";
import { mmss, parseDuration } from "@/lib/format";
import { CUSTOM_TIMER_KEY, newTimer, type TimerState } from "@/lib/timer";

/**
 * Free-running darkroom timers: one-off countdowns and the user's own saved
 * step sequences (dev → stop → fix → wash), either rolling from step to step
 * on their own or waiting for a tap between trays.
 */


type ActiveTimer = { name: string; timer: TimerState };

function loadActive(): ActiveTimer | null {
  try {
    return JSON.parse(localStorage.getItem(CUSTOM_TIMER_KEY) ?? "null") as ActiveTimer | null;
  } catch {
    return null;
  }
}

function step(name: string, duration_sec: number, key = `step${Date.now()}${Math.random().toString(36).slice(2, 6)}`): TemplateStep {
  return {
    key,
    name,
    duration_sec,
    agitation_initial_sec: 0,
    agitation_interval_sec: 0,
    agitation_duration_sec: 0,
    is_dev: false,
  };
}

const totalSec = (steps: TemplateStep[]) => steps.reduce((n, s) => n + s.duration_sec, 0);

export default function TimerPage() {
  const [active, setActive] = useState<ActiveTimer | null>(loadActive);
  const save = (next: ActiveTimer | null) => {
    if (next) localStorage.setItem(CUSTOM_TIMER_KEY, JSON.stringify(next));
    else localStorage.removeItem(CUSTOM_TIMER_KEY);
    setActive(next);
  };
  // Opens the timer ready to go: it begins counting only when Start is tapped.
  const start = (name: string, steps: TemplateStep[], autoAdvance: boolean) => {
    save({ name, timer: newTimer(steps, autoAdvance) });
  };

  if (active) return <Running active={active} onChange={save} onRestart={start} />;
  return <Picker onStart={start} />;
}

// ───────────────────────── running ─────────────────────────

function Running({
  active,
  onChange,
  onRestart,
}: {
  active: ActiveTimer;
  onChange: (a: ActiveTimer | null) => void;
  onRestart: (name: string, steps: TemplateStep[], autoAdvance: boolean) => void;
}) {
  const { prefs } = useApp();
  const [confirmStop, setConfirmStop] = useState(false);
  const { timer } = active;
  const multi = timer.steps.length > 1;
  const done = timer.phase === "done";

  return (
    <>
      <PageHeader
        title={active.name}
        subtitle={multi ? `${timer.steps.length} steps · ${mmss(totalSec(timer.steps))}` : mmss(totalSec(timer.steps))}
      />
      {multi && !done && (
        <Segmented
          className="mb-4"
          value={timer.autoAdvance ? "auto" : "tap"}
          onChange={(v) => onChange({ ...active, timer: { ...timer, autoAdvance: v === "auto" } })}
          options={[
            { value: "tap", label: "Wait for tap" },
            { value: "auto", label: "Auto-advance" },
          ]}
        />
      )}
      <RunTimer
        state={timer}
        setState={(t) => onChange({ ...active, timer: t })}
        opts={{ sound: prefs.sound, vibration: prefs.vibration, keepAwake: prefs.keep_awake }}
        readyHint="Move to the next tray, then tap Start."
      />
      <div className="mt-6">
        {done ? (
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-14 text-lg" onClick={() => onRestart(active.name, timer.steps, !!timer.autoAdvance)}>
              <RotateCcw /> Run again
            </Button>
            <Button variant="outline" className="h-14 text-lg" onClick={() => onChange(null)}>
              Close
            </Button>
          </div>
        ) : confirmStop ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="destructive" className="h-12" onClick={() => onChange(null)}>
              Stop timer
            </Button>
            <Button variant="outline" className="h-12" onClick={() => setConfirmStop(false)}>
              Keep going
            </Button>
          </div>
        ) : (
          <Button variant="ghost" className="h-12 w-full" onClick={() => setConfirmStop(true)}>
            Stop…
          </Button>
        )}
      </div>
    </>
  );
}

// ───────────────────────── picker ─────────────────────────

const PRESETS = [30, 60, 120, 180, 300, 600];

const PRINT_TRAYS: SequenceInput = {
  name: "Print trays",
  auto_advance: false,
  steps: [step("Developer", 60), step("Stop", 30), step("Fixer", 120), step("Wash", 300)],
};

function Picker({ onStart }: { onStart: (name: string, steps: TemplateStep[], autoAdvance: boolean) => void }) {
  const sequences = useLoad(() => listSequencesApi(), []);
  const [customText, setCustomText] = useState("");
  const custom = parseDuration(customText);
  const [editing, setEditing] = useState<{ id: number; form: SequenceInput } | null>(null);

  const quick = (sec: number) => onStart("Quick timer", [step("Timer", sec, "quick")], false);

  return (
    <>
      <PageHeader title="Timer" subtitle="Quick countdowns and your own step sequences." />

      <Section title="Quick timer">
        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((sec) => (
            <Button key={sec} variant="outline" className="h-14 text-lg tabular-nums" onClick={() => quick(sec)}>
              {mmss(sec)}
            </Button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input
            className="h-14 flex-1 text-lg"
            inputMode="numeric"
            placeholder="Other, e.g. 4:30"
            aria-label="Custom time (m:ss)"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
          />
          <Button className="h-14 px-6 text-lg" disabled={!custom} onClick={() => custom && quick(custom)}>
            <Play /> Start
          </Button>
        </div>
      </Section>

      <Section
        title="My timers"
        action={
          <Button
            variant="outline"
            onClick={() => setEditing({ id: 0, form: { name: "New timer", auto_advance: false, steps: [step("Step 1", 60)] } })}
          >
            <Plus /> New
          </Button>
        }
      >
        <ErrorNote>{sequences.error}</ErrorNote>
        {sequences.data && sequences.data.length === 0 && (
          <>
            <Empty>No timers yet. Save the steps you repeat, like developer → stop → fix → wash for prints.</Empty>
            <Button variant="outline" className="mt-2 h-12 w-full" onClick={() => setEditing({ id: 0, form: structuredClone(PRINT_TRAYS) })}>
              <Plus /> Start from a print-tray timer
            </Button>
          </>
        )}
        {!!sequences.data?.length && (
          <ul className="border-border divide-border divide-y rounded-lg border">
            {sequences.data.map((seq) => (
              <SequenceRow
                key={seq.id}
                seq={seq}
                onEdit={() =>
                  setEditing({ id: seq.id, form: { name: seq.name, auto_advance: seq.auto_advance, steps: seq.steps } })
                }
                onStart={() => onStart(seq.name, seq.steps, seq.auto_advance)}
              />
            ))}
          </ul>
        )}
      </Section>

      {editing && (
        <EditDialog
          title={editing.form.name || "Timer"}
          open
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (editing.id) await updateSequenceApi(editing.id, editing.form);
            else await createSequenceApi(editing.form);
            sequences.reload();
          }}
          onDelete={
            editing.id
              ? async () => {
                  await deleteSequenceApi(editing.id);
                  sequences.reload();
                }
              : undefined
          }
        >
          <SequenceForm form={editing.form} onChange={(form) => setEditing({ ...editing, form })} />
        </EditDialog>
      )}
    </>
  );
}

function SequenceRow({ seq, onEdit, onStart }: { seq: TimerSequence; onEdit: () => void; onStart: () => void }) {
  return (
    <li className="flex items-center gap-2 pr-3">
      <button type="button" onClick={onEdit} className="hover:bg-accent flex min-h-16 min-w-0 flex-1 flex-col justify-center px-3 py-2 text-left">
        <span className="flex items-center gap-2 font-medium">
          {seq.name}
          <Badge variant="outline">{seq.auto_advance ? "Auto" : "Tap"}</Badge>
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {seq.steps.map((s) => s.name).join(" → ")} · {mmss(totalSec(seq.steps))}
        </span>
      </button>
      <Button size="icon" className="size-12 shrink-0" aria-label={`Start ${seq.name}`} onClick={onStart}>
        <Play className="size-7" />
      </Button>
    </li>
  );
}

// ───────────────────────── editor ─────────────────────────

function SequenceForm({ form, onChange }: { form: SequenceInput; onChange: (f: SequenceInput) => void }) {
  const templates = useLoad(() => listTemplatesApi(), []);
  const set = (patch: Partial<SequenceInput>) => onChange({ ...form, ...patch });
  const setStep = (i: number, patch: Partial<TemplateStep>) =>
    set({ steps: form.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: number) => {
    const steps = [...form.steps];
    const [s] = steps.splice(i, 1);
    steps.splice(i + d, 0, s!);
    set({ steps });
  };
  const copyFrom = (id: string) => {
    const t = templates.data?.find((x) => String(x.id) === id);
    if (!t) return;
    // A process template's developer step takes its time from a recipe: give it a starting value to edit.
    set({ steps: t.steps.map((s) => ({ ...s, key: step("", 0).key, is_dev: false, duration_sec: s.duration_sec > 0 ? s.duration_sec : 60 })) });
  };

  return (
    <>
      <Field label="Name">
        <Input className="h-12" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Between steps">
        <Segmented
          value={form.auto_advance ? "auto" : "tap"}
          onChange={(v) => set({ auto_advance: v === "auto" })}
          options={[
            { value: "tap", label: "Wait for tap" },
            { value: "auto", label: "Auto-advance" },
          ]}
        />
      </Field>
      {!!templates.data?.length && (
        <Field label="Copy steps from a process">
          <Select value="" onValueChange={copyFrom}>
            <SelectTrigger className="h-12 w-full">
              <SelectValue placeholder="Choose a process template" />
            </SelectTrigger>
            <SelectContent>
              {templates.data.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {form.steps.map((s, i) => {
        const agitates = s.agitation_initial_sec !== 0 || s.agitation_interval_sec > 0;
        return (
          <div key={s.key} className="border-border grid gap-3 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <Input
                className="h-11 min-w-0 flex-1 font-medium"
                aria-label={`Step ${i + 1} name`}
                value={s.name}
                onChange={(e) => setStep(i, { name: e.target.value })}
              />
              <Button size="icon" variant="outline" className="size-11" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp />
              </Button>
              <Button size="icon" variant="outline" className="size-11" aria-label="Move down" disabled={i === form.steps.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-11"
                aria-label="Remove step"
                disabled={form.steps.length === 1}
                onClick={() => set({ steps: form.steps.filter((_, j) => j !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Time (m:ss)">
                <Input
                  className="h-11"
                  inputMode="numeric"
                  defaultValue={mmss(s.duration_sec)}
                  onChange={(e) => {
                    const d = parseDuration(e.target.value);
                    if (d) setStep(i, { duration_sec: d });
                  }}
                />
              </Field>
              <div className="flex items-end justify-between gap-2 pb-2">
                <span className="text-sm">Agitate</span>
                <Switch
                  checked={agitates}
                  onCheckedChange={(on) =>
                    setStep(
                      i,
                      on
                        ? { agitation_initial_sec: 30, agitation_interval_sec: 60, agitation_duration_sec: 10 }
                        : { agitation_initial_sec: 0, agitation_interval_sec: 0, agitation_duration_sec: 0 },
                    )
                  }
                />
              </div>
            </div>
            {agitates && (
              <AgitationFields
                initial={s.agitation_initial_sec}
                interval={s.agitation_interval_sec}
                duration={s.agitation_duration_sec}
                onChange={(a) => setStep(i, a)}
              />
            )}
          </div>
        );
      })}
      <Button variant="outline" className="h-12" onClick={() => set({ steps: [...form.steps, step(`Step ${form.steps.length + 1}`, 60)] })}>
        <Plus /> Add step
      </Button>
    </>
  );
}
