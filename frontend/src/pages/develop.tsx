import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, FlaskConical, Play, Timer, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, ErrorNote, Field, NumberInput, PageHeader, Section, Segmented, Stat, errMsg, go } from "@/components/lab";
import { RunTimer } from "@/components/run-timer";
import Chemistry, { batchWarning } from "@/pages/chemistry";
import { Rating } from "@/pages/log";
import { useApp, useLoad } from "@/lib/app-context";
import {
  createSessionApi,
  devTimeApi,
  isOffline,
  listBatchesApi,
  listDevelopersApi,
  listFilmsApi,
  listRecipesApi,
  listSessionsApi,
  listTemplatesApi,
  type Batch,
  type DevTimeResult,
  type Process,
  type ProcessTemplate,
  type Recipe,
  type SessionInput,
  type TemplateStep,
} from "@/lib/api";
import { devTimeOffline } from "@/lib/calc";
import { cToF, fToC, mmss, parseDuration, processLabel, round, stops, temp } from "@/lib/format";
import { newTimer, type TimerState } from "@/lib/timer";

// ───────────────────────── active run (survives reloads) ─────────────────────────

type RunMeta = {
  film_id: number;
  film_label: string;
  recipe_id: number;
  developer_id: number;
  developer_label: string;
  process: Process;
  dilution: string;
  ei: number;
  temp_c: number;
  dev_time_sec: number;
  format: string;
  roll_label: string;
  batch_ids: number[];
};
type ActiveRun = { timer: TimerState; meta: RunMeta };

const RUN_KEY = "lab.activeRun";
const PENDING_KEY = "lab.pendingSessions";

function loadRun(): ActiveRun | null {
  try {
    return JSON.parse(localStorage.getItem(RUN_KEY) ?? "null") as ActiveRun | null;
  } catch {
    return null;
  }
}
function saveRun(run: ActiveRun | null) {
  if (run) localStorage.setItem(RUN_KEY, JSON.stringify(run));
  else localStorage.removeItem(RUN_KEY);
}

/** Sessions saved while offline wait here and are sent on the next visit to Develop. */
function pending(): SessionInput[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]") as SessionInput[];
  } catch {
    return [];
  }
}
async function flushPending() {
  const queue = pending();
  const left: SessionInput[] = [];
  for (const s of queue) {
    try {
      await createSessionApi(s);
    } catch (e) {
      if (isOffline(e)) left.push(s);
    }
  }
  if (left.length) localStorage.setItem(PENDING_KEY, JSON.stringify(left));
  else localStorage.removeItem(PENDING_KEY);
  return queue.length - left.length;
}

// ───────────────────────── page ─────────────────────────

export default function DevelopPage({ rest }: { rest: string[] }) {
  if (rest[0] === "run") return <RunScreen />;
  if (rest[0] === "setup") return <Setup recipeId={rest[1] === "custom" ? 0 : Number(rest[1]) || 0} />;
  if (rest[0] === "chemistry")
    return (
      <>
        <PageHeader title="Chemistry" subtitle="Mixed batches, capacity and shelf life." />
        <Segmented value="chemistry" onChange={(v) => go(v === "start" ? "develop" : "develop/chemistry")} options={TOP} className="mb-4" />
        <Chemistry />
      </>
    );
  return <Home />;
}

const TOP = [
  { value: "start", label: "Develop" },
  { value: "chemistry", label: "Chemistry" },
];

function Home() {
  const run = loadRun();
  const sessions = useLoad(() => listSessionsApi({ per_page: 30 }), []);
  const recipes = useLoad(() => listRecipesApi(), []);
  const films = useLoad(() => listFilmsApi(), []);
  const batches = useLoad(() => listBatchesApi(), []);
  const [filmId, setFilmId] = useState(0);
  const [flushed, setFlushed] = useState(0);
  const waiting = pending().length;

  useEffect(() => {
    if (waiting) void flushPending().then((n) => n && setFlushed(n));
  }, [waiting]);

  const recent = useMemo(() => {
    const seen = new Set<number>();
    const out: Recipe[] = [];
    for (const s of sessions.data?.items ?? []) {
      if (!s.recipe_id || seen.has(s.recipe_id)) continue;
      seen.add(s.recipe_id);
      const r = recipes.data?.find((x) => x.id === s.recipe_id);
      if (r) out.push(r);
      if (out.length >= 4) break;
    }
    return out;
  }, [sessions.data, recipes.data]);

  const filmRecipes = (recipes.data ?? []).filter((r) => r.film_id === filmId);
  const alerts = (batches.data ?? []).filter((b) => b.status !== "ok");

  return (
    <>
      <PageHeader title="Develop" subtitle="Pick a recipe, mix, and run the timer." />
      <Segmented value="start" onChange={(v) => go(v === "start" ? "develop" : "develop/chemistry")} options={TOP} className="mb-5" />

      {run && run.timer.phase !== "done" && (
        <Button size="lg" className="mb-5 h-16 w-full justify-between text-lg" onClick={() => go("develop/run")}>
          <span className="flex items-center gap-2">
            <Timer className="size-6" /> Resume: {run.meta.film_label}
          </span>
          <ChevronRight />
        </Button>
      )}
      {run && run.timer.phase === "done" && (
        <Button size="lg" className="mb-5 h-16 w-full justify-between text-lg" onClick={() => go("develop/run")}>
          <span>Save last session to the log</span>
          <ChevronRight />
        </Button>
      )}
      {flushed > 0 && <p className="mb-4 text-sm">Sent {flushed} session(s) saved while offline.</p>}

      {alerts.length > 0 && (
        <Section title="Chemistry">
          <ul className="grid gap-2">
            {alerts.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => go("develop/chemistry")}
                  className="border-foreground flex w-full items-center gap-2 rounded-lg border-2 p-3 text-left text-sm"
                >
                  <AlertTriangle className="size-5 shrink-0" />
                  <span>
                    <b>{b.chemical}</b> — {batchWarning(b)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Quick start">
        {recent.length === 0 ? (
          <Empty>Recipes you develop with appear here for one-tap starts.</Empty>
        ) : (
          <ul className="grid gap-2">
            {recent.map((r) => (
              <li key={r.id}>
                <RecipeButton r={r} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Choose a recipe">
        <div className="grid gap-3">
          <Select value={String(filmId)} onValueChange={(v) => setFilmId(Number(v))}>
            <SelectTrigger className="h-14 w-full text-base">
              <SelectValue placeholder="Film…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Choose a film…</SelectItem>
              {films.data?.map((f) => (
                <SelectItem key={f.id} value={String(f.id)}>
                  {f.manufacturer} {f.name} · {processLabel(f.process)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {filmId > 0 && filmRecipes.length === 0 && <Empty>No recipes for this film yet — add one in Library, or run a custom session.</Empty>}
          <ul className="grid gap-2">
            {filmRecipes.map((r) => (
              <li key={r.id}>
                <RecipeButton r={r} />
              </li>
            ))}
          </ul>
          <Button variant="outline" className="h-12" onClick={() => go("develop/setup/custom")}>
            Custom session (no recipe)
          </Button>
        </div>
      </Section>
      <ErrorNote>{recipes.error ?? films.error}</ErrorNote>
    </>
  );
}

function RecipeButton({ r }: { r: Recipe }) {
  return (
    <button
      type="button"
      onClick={() => go(`develop/setup/${r.id}`)}
      className="border-border hover:bg-accent flex min-h-16 w-full items-center gap-3 rounded-lg border p-3 text-left"
    >
      <Play className="size-6 shrink-0" />
      <span className="flex-1">
        <span className="block font-medium">
          {r.film_manufacturer} {r.film_name} @ EI {r.ei}
        </span>
        <span className="text-muted-foreground block text-xs">
          {r.developer_name} {r.dilution} · {mmss(r.time_sec)} @ {r.temp_c}°C
          {r.notes && ` · ${r.notes}`}
        </span>
      </span>
    </button>
  );
}

// ───────────────────────── setup ─────────────────────────

function pickTemplate(templates: ProcessTemplate[], process: Process) {
  const forProcess = templates.filter((t) => t.process === process);
  return (
    forProcess.find((t) => t.owner_id > 0 && t.is_default) ??
    forProcess.find((t) => t.is_default) ??
    forProcess[0] ??
    null
  );
}

function Setup({ recipeId }: { recipeId: number }) {
  const { prefs } = useApp();
  const recipes = useLoad(() => listRecipesApi(), []);
  const films = useLoad(() => listFilmsApi(), []);
  const devs = useLoad(() => listDevelopersApi(), []);
  const templates = useLoad(() => listTemplatesApi(), []);
  const batches = useLoad(() => listBatchesApi(), []);
  const recipe = recipes.data?.find((r) => r.id === recipeId) ?? null;

  // Custom-session fields (prefilled from the recipe when there is one).
  const [filmId, setFilmId] = useState(0);
  const [devId, setDevId] = useState(0);
  const [dilution, setDilution] = useState("stock");
  const [baseText, setBaseText] = useState("10:00");
  const [recipeTemp, setRecipeTemp] = useState(20);
  const [recipeEi, setRecipeEi] = useState(400);
  // Today's conditions.
  const [actualTemp, setActualTemp] = useState<number | null>(null);
  const [ei, setEi] = useState<number | null>(null);
  const [templateId, setTemplateId] = useState(0);
  const [batchIds, setBatchIds] = useState<number[]>([]);
  const [format, setFormat] = useState("35mm");
  const [rollLabel, setRollLabel] = useState("");
  const [override, setOverride] = useState("");

  const film = films.data?.find((f) => f.id === (recipe?.film_id ?? filmId));
  const process: Process = recipe?.process ?? film?.process ?? "bw";
  const base = recipe?.time_sec ?? parseDuration(baseText) ?? 0;
  const rTemp = recipe?.temp_c ?? recipeTemp;
  const rEi = recipe?.ei ?? recipeEi;
  const tActual = actualTemp ?? rTemp;
  const shotEi = ei ?? rEi;

  useEffect(() => {
    if (!film) return;
    if (ei === null) setEi(rEi);
    setFormat((f) => (film.formats.includes(f) ? f : (film.formats[0] ?? f)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film?.id]);

  const template = templates.data?.find((t) => t.id === templateId) ?? pickTemplate(templates.data ?? [], process);
  // Kits only belong to their own process; B&W developer batches don't belong in colour runs.
  const liveBatches = (batches.data ?? []).filter(
    (b) =>
      !b.retired &&
      !(b.kind === "c41_kit" && process !== "c41") &&
      !(b.kind === "e6_kit" && process !== "e6") &&
      !(b.kind === "developer" && process !== "bw"),
  );
  const extraPct = liveBatches.filter((b) => batchIds.includes(b.id)).reduce((n, b) => n + b.time_comp_pct, 0);

  const [calc, setCalc] = useState<{ r: DevTimeResult; offline: boolean } | null>(null);
  useEffect(() => {
    if (!base) return;
    const args = {
      base_time_sec: base,
      recipe_temp_c: rTemp,
      actual_temp_c: tActual,
      recipe_ei: rEi,
      target_ei: shotEi,
      process,
      extra_pct: extraPct,
    };
    let alive = true;
    const id = window.setTimeout(() => {
      devTimeApi(args)
        .then((r) => alive && setCalc({ r, offline: false }))
        .catch(() => alive && setCalc({ r: devTimeOffline(args), offline: true }));
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [base, rTemp, tActual, rEi, shotEi, process, extraPct]);

  const devTime = parseDuration(override) ?? calc?.r.adjusted_time_sec ?? base;

  const steps: TemplateStep[] = (template?.steps ?? []).map((s) =>
    s.is_dev
      ? {
          ...s,
          duration_sec: devTime,
          ...(recipe
            ? {
                agitation_initial_sec: recipe.agitation_initial_sec,
                agitation_interval_sec: recipe.agitation_interval_sec,
                agitation_duration_sec: recipe.agitation_duration_sec,
              }
            : {}),
        }
      : s,
  );

  const canStart = steps.length > 0 && devTime > 0 && !!film;
  const unit = prefs.temp_unit;
  const showTemp = (c: number) => (unit === "f" ? cToF(c) : c);
  const fromUnit = (v: number) => (unit === "f" ? fToC(v) : v);

  function start() {
    if (!film || !template) return;
    const dev = devs.data?.find((d) => d.id === (recipe?.developer_id ?? devId));
    const run: ActiveRun = {
      timer: newTimer(steps),
      meta: {
        film_id: film.id,
        film_label: `${film.manufacturer} ${film.name}`,
        recipe_id: recipe?.id ?? 0,
        developer_id: recipe?.developer_id ?? devId,
        developer_label: recipe?.developer_name ?? dev?.name ?? "",
        process,
        dilution: recipe?.dilution ?? dilution,
        ei: shotEi,
        temp_c: tActual,
        dev_time_sec: devTime,
        format,
        roll_label: rollLabel,
        batch_ids: batchIds,
      },
    };
    saveRun(run);
    go("develop/run");
  }

  if (recipeId && recipes.loading) return <p className="text-muted-foreground">Loading…</p>;
  if (recipeId && !recipe) return <ErrorNote>{recipes.error ?? "Recipe not found."}</ErrorNote>;

  return (
    <>
      <PageHeader
        title={recipe ? `${recipe.film_manufacturer} ${recipe.film_name}` : "Custom session"}
        subtitle={
          recipe
            ? `${recipe.developer_name} ${recipe.dilution} · EI ${recipe.ei} · ${mmss(recipe.time_sec)} @ ${temp(recipe.temp_c, unit)}`
            : "Pick the film and developer, and enter your own time."
        }
        action={
          <Button variant="ghost" size="icon" className="size-12" aria-label="Back" onClick={() => go("develop")}>
            <X />
          </Button>
        }
      />

      {!recipe && (
        <Section title="Recipe">
          <div className="grid gap-3">
            <Field label="Film">
              <Select value={String(filmId)} onValueChange={(v) => setFilmId(Number(v))}>
                <SelectTrigger className="h-12 w-full">
                  <SelectValue placeholder="Film" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Choose…</SelectItem>
                  {films.data?.map((f) => (
                    <SelectItem key={f.id} value={String(f.id)}>
                      {f.manufacturer} {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Developer">
              <Select value={String(devId)} onValueChange={(v) => setDevId(Number(v))}>
                <SelectTrigger className="h-12 w-full">
                  <SelectValue placeholder="Developer" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">—</SelectItem>
                  {devs.data?.map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dilution">
                <Input className="h-12" value={dilution} onChange={(e) => setDilution(e.target.value)} />
              </Field>
              <Field label="Time (m:ss)">
                <Input className="h-12 text-lg" value={baseText} onChange={(e) => setBaseText(e.target.value)} />
              </Field>
              <Field label={`At temp (°${unit.toUpperCase()})`}>
                <NumberInput value={showTemp(recipeTemp)} onChange={(v) => setRecipeTemp(fromUnit(v))} />
              </Field>
              <Field label="For EI">
                <NumberInput value={recipeEi} onChange={(v) => setRecipeEi(Math.round(v))} />
              </Field>
            </div>
          </div>
        </Section>
      )}

      <Section title="Today">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Developer temp (°${unit.toUpperCase()})`}>
              <NumberInput value={showTemp(tActual)} onChange={(v) => setActualTemp(fromUnit(v))} />
            </Field>
            <Field label="Shot at EI" hint={stops(Math.log2(shotEi / Math.max(1, rEi)))}>
              <NumberInput value={shotEi} onChange={(v) => setEi(Math.round(v))} />
            </Field>
          </div>
          <div className="grid grid-cols-5 gap-2" role="group" aria-label="Push or pull">
            {[-1, 0, 1, 2, 3].map((p) => {
              const target = Math.round(rEi * 2 ** p);
              const active = shotEi === target;
              return (
                <Button
                  key={p}
                  variant={active ? "default" : "outline"}
                  aria-pressed={active}
                  className="h-11 px-1"
                  onClick={() => setEi(target)}
                >
                  {p === 0 ? "None" : p > 0 ? `Push +${p}` : `Pull ${p}`}
                </Button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Format">
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger className="h-12 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(film?.formats.length ? film.formats : ["35mm", "120", "sheet"]).map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Roll label">
              <Input className="h-12" value={rollLabel} onChange={(e) => setRollLabel(e.target.value)} placeholder="optional" />
            </Field>
          </div>
        </div>
      </Section>

      {liveBatches.length > 0 && (
        <Section title="Chemistry used">
          <ul className="grid gap-2">
            {liveBatches.map((b: Batch) => {
              const on = batchIds.includes(b.id);
              return (
                <li key={b.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setBatchIds(on ? batchIds.filter((x) => x !== b.id) : [...batchIds, b.id])}
                    className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border p-3 text-left text-sm ${on ? "border-foreground border-2" : "border-border"}`}
                  >
                    <span>
                      <b>{b.chemical}</b>
                      {b.time_comp_pct > 0 && <span className="text-muted-foreground"> · +{b.time_comp_pct}% time</span>}
                    </span>
                    {b.status !== "ok" ? <Badge>{b.status}</Badge> : on ? <Badge variant="outline">used</Badge> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section title="Developer time">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Stat big label="Develop for" value={mmss(devTime)} />
            <div className="grid gap-1 text-sm">
              <span>Recipe {mmss(base)}</span>
              {calc && (
                <>
                  <span>Temp ×{round(calc.r.temp_factor, 2)}</span>
                  <span>Push/pull ×{round(calc.r.push_factor, 2)}</span>
                  {extraPct > 0 && <span>Batch +{extraPct}%</span>}
                </>
              )}
            </div>
          </div>
          {calc?.offline && (
            <Badge variant="outline" className="gap-1">
              <WifiOff className="size-3" /> calculated on device
            </Badge>
          )}
          {calc?.r.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </p>
          ))}
          <Field label="Override time (m:ss)" hint="Leave empty to use the calculated time.">
            <Input className="h-12 text-lg" value={override} onChange={(e) => setOverride(e.target.value)} placeholder={mmss(calc?.r.adjusted_time_sec ?? base)} />
          </Field>
        </div>
      </Section>

      <Section title="Steps">
        <Select value={String(template?.id ?? 0)} onValueChange={(v) => setTemplateId(Number(v))}>
          <SelectTrigger className="mb-3 h-12 w-full">
            <SelectValue placeholder="Template" />
          </SelectTrigger>
          <SelectContent>
            {(templates.data ?? [])
              .filter((t) => t.process === process)
              .map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <ol className="border-border divide-border divide-y rounded-lg border text-sm">
          {steps.map((s, i) => (
            <li key={s.key + i} className="flex justify-between px-3 py-2">
              <span className={s.is_dev ? "font-semibold" : undefined}>{s.name}</span>
              <span className="font-mono tabular-nums">{mmss(s.duration_sec)}</span>
            </li>
          ))}
        </ol>
        {recipe?.agitation && <p className="text-muted-foreground mt-2 text-sm">Agitation: {recipe.agitation}</p>}
      </Section>

      <ErrorNote>{templates.error ?? films.error}</ErrorNote>
      <Button size="lg" className="sticky bottom-20 h-16 w-full text-xl" disabled={!canStart} onClick={start}>
        <Play className="size-6" /> Start timer
      </Button>
    </>
  );
}

// ───────────────────────── run + save ─────────────────────────

function RunScreen() {
  const { prefs } = useApp();
  const [run, setRun] = useState<ActiveRun | null>(loadRun);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!run) {
    return (
      <>
        <PageHeader title="Timer" />
        <Empty>No session running. Start one from Develop.</Empty>
        <Button className="mt-4 h-12 w-full" onClick={() => go("develop")}>
          Back to Develop
        </Button>
      </>
    );
  }

  const setTimer = (timer: TimerState) => {
    const next = { ...run, timer };
    saveRun(next);
    setRun(next);
  };

  return (
    <>
      <PageHeader
        title={run.meta.film_label}
        subtitle={`${run.meta.developer_label} ${run.meta.dilution} · EI ${run.meta.ei} · ${temp(run.meta.temp_c, prefs.temp_unit)}`}
      />
      {run.timer.phase === "done" ? (
        <SaveSession run={run} onSaved={() => { saveRun(null); go("log"); }} />
      ) : (
        <RunTimer
          state={run.timer}
          setState={setTimer}
          opts={{ sound: prefs.sound, vibration: prefs.vibration, keepAwake: prefs.keep_awake }}
        />
      )}
      <div className="mt-6">
        {confirmDiscard ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="destructive" className="h-12" onClick={() => { saveRun(null); go("develop"); }}>
              Discard session
            </Button>
            <Button variant="outline" className="h-12" onClick={() => setConfirmDiscard(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button variant="ghost" className="h-12 w-full" onClick={() => setConfirmDiscard(true)}>
            Discard…
          </Button>
        )}
      </div>
    </>
  );
}

function SaveSession({ run, onSaved }: { run: ActiveRun; onSaved: () => void }) {
  const devIndex = run.timer.steps.findIndex((s) => s.is_dev);
  const [rollLabel, setRollLabel] = useState(run.meta.roll_label);
  const [camera, setCamera] = useState(localStorage.getItem("lab.lastCamera") ?? "");
  const [frames, setFrames] = useState(run.meta.format === "120" ? 12 : run.meta.format === "sheet" ? 1 : 36);
  const [rating, setRating] = useState(0);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  async function save() {
    const body: SessionInput & { batch_ids: number[] } = {
      film_id: run.meta.film_id,
      recipe_id: run.meta.recipe_id,
      developer_id: run.meta.developer_id,
      process: run.meta.process,
      roll_label: rollLabel,
      format: run.meta.format,
      frames,
      camera,
      ei: run.meta.ei,
      dilution: run.meta.dilution,
      temp_c: run.meta.temp_c,
      dev_time_sec: devIndex >= 0 ? Math.round(run.timer.actualSec[devIndex] ?? run.meta.dev_time_sec) : run.meta.dev_time_sec,
      steps_log: run.timer.steps.map((s, i) => ({
        key: s.key,
        name: s.name,
        planned_sec: run.timer.plannedSec[i] ?? s.duration_sec,
        actual_sec: Math.round(run.timer.actualSec[i] ?? 0),
      })),
      notes,
      rating,
      developed_at: Date.now(),
      batch_ids: run.meta.batch_ids,
    };
    setBusy(true);
    setError(null);
    localStorage.setItem("lab.lastCamera", camera);
    try {
      await createSessionApi(body);
      onSaved();
    } catch (e) {
      if (isOffline(e)) {
        localStorage.setItem(PENDING_KEY, JSON.stringify([...pending(), body]));
        setQueued(true);
        window.setTimeout(onSaved, 1200);
      } else setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="border-border rounded-lg border p-3 text-center">
        <div className="text-2xl font-bold uppercase">Done</div>
        <p className="text-muted-foreground text-sm">Hang to dry, then log how it came out.</p>
      </div>
      <ol className="text-sm">
        {run.timer.steps.map((s, i) => (
          <li key={s.key + i} className="flex justify-between py-1 font-mono tabular-nums">
            <span className="font-sans">{s.name}</span>
            <span>
              {mmss(run.timer.actualSec[i] ?? 0)} <span className="text-muted-foreground">/ {mmss(run.timer.plannedSec[i] ?? 0)}</span>
            </span>
          </li>
        ))}
      </ol>
      <Field label="Result">
        <Rating value={rating} onChange={setRating} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Roll / label">
          <Input className="h-12" value={rollLabel} onChange={(e) => setRollLabel(e.target.value)} />
        </Field>
        <Field label="Camera">
          <Input className="h-12" value={camera} onChange={(e) => setCamera(e.target.value)} />
        </Field>
        <Field label="Frames">
          <NumberInput value={frames} onChange={(n) => setFrames(Math.round(n))} />
        </Field>
      </div>
      <Field label="Notes">
        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Density, contrast, anything odd…" />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      {queued && <p className="text-sm">Offline: saved on this phone, it will sync next time you open Develop.</p>}
      <Button size="lg" className="h-16 text-xl" disabled={busy} onClick={() => void save()}>
        <FlaskConical className="size-6" /> Save to log
      </Button>
    </div>
  );
}
