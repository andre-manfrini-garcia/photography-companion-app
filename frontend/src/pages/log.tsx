import { useEffect, useState } from "react";
import { Search, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, ErrorNote, Field, NumberInput, PageHeader, Section, Segmented, errMsg } from "@/components/lab";
import { useApp, useLoad } from "@/lib/app-context";
import {
  deleteSessionApi,
  filmStatsApi,
  listFilmsApi,
  listSessionsApi,
  updateSessionApi,
  type DevSession,
  type SessionInput,
} from "@/lib/api";
import { dateShort, mmss, processLabel, round, temp } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function LogPage() {
  const [view, setView] = useState<"history" | "stats">("history");
  return (
    <>
      <PageHeader title="Development log" />
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: "history", label: "History" },
          { value: "stats", label: "Per-film stats" },
        ]}
        className="mb-4"
      />
      {view === "history" ? <History /> : <Stats />}
    </>
  );
}

export function Rating({ value, onChange, size = "size-8" }: { value: number; onChange?: (n: number) => void; size?: string }) {
  return (
    <div className="flex gap-1" role={onChange ? "radiogroup" : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => onChange(value === n ? 0 : n)}
            className="flex min-h-12 min-w-12 items-center justify-center"
          >
            <Star className={cn(size, n <= value ? "fill-current" : "text-muted-foreground")} />
          </button>
        ) : (
          <Star key={n} className={cn("size-4", n <= value ? "fill-current" : "text-muted-foreground")} />
        ),
      )}
    </div>
  );
}

function History() {
  const { prefs } = useApp();
  const films = useLoad(() => listFilmsApi(), []);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filmId, setFilmId] = useState(0);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DevSession | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebounced(q);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(id);
  }, [q]);

  const sessions = useLoad(
    () => listSessionsApi({ q: debounced, film_id: filmId || undefined, page, per_page: 25 }),
    [debounced, filmId, page],
  );

  return (
    <>
      <div className="mb-3 grid gap-2">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input className="h-12 pl-9" placeholder="Search film, camera, roll, notes…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={String(filmId)} onValueChange={(v) => { setFilmId(Number(v)); setPage(1); }}>
          <SelectTrigger className="h-12 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="0">All films</SelectItem>
            {films.data?.map((f) => (
              <SelectItem key={f.id} value={String(f.id)}>
                {f.manufacturer} {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ErrorNote>{sessions.error}</ErrorNote>
      {sessions.data && sessions.data.items.length === 0 && (
        <Empty>{debounced || filmId ? "Nothing matches." : "No rolls logged yet. Develop one from the Develop tab."}</Empty>
      )}
      <ul className="grid gap-2">
        {sessions.data?.items.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => setEditing(s)} className="border-border hover:bg-accent w-full rounded-lg border p-3 text-left">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">
                    {s.film_manufacturer} {s.film_name} @ EI {s.ei}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {dateShort(s.developed_at)} · {processLabel(s.process)} · {s.developer_name ?? "—"} {s.dilution} ·{" "}
                    {mmss(s.dev_time_sec)} @ {temp(s.temp_c, prefs.temp_unit)}
                  </div>
                </div>
                {s.rating > 0 && <Rating value={s.rating} />}
              </div>
              {(s.roll_label || s.camera || s.notes) && (
                <div className="mt-1 text-sm">
                  {[s.roll_label, s.camera, s.format, s.frames ? `${s.frames} frames` : ""].filter(Boolean).join(" · ")}
                  {s.notes && <p className="text-muted-foreground mt-1 line-clamp-2">{s.notes}</p>}
                </div>
              )}
            </button>
          </li>
        ))}
      </ul>
      {sessions.data && (sessions.data.prevPage || sessions.data.nextPage) && (
        <div className="mt-3 flex justify-between">
          <Button variant="outline" className="h-12" disabled={!sessions.data.prevPage} onClick={() => setPage((p) => p - 1)}>
            Newer
          </Button>
          <span className="text-muted-foreground self-center text-sm">
            Page {sessions.data.curPage} of {sessions.data.pageTotal}
          </span>
          <Button variant="outline" className="h-12" disabled={!sessions.data.nextPage} onClick={() => setPage((p) => p + 1)}>
            Older
          </Button>
        </div>
      )}
      {editing && (
        <EditSession
          session={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            sessions.reload();
          }}
        />
      )}
    </>
  );
}

function EditSession({ session, onClose, onSaved }: { session: DevSession; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<SessionInput>({
    film_id: session.film_id,
    recipe_id: session.recipe_id,
    developer_id: session.developer_id,
    process: session.process || "bw",
    roll_label: session.roll_label,
    format: session.format,
    frames: session.frames,
    camera: session.camera,
    ei: session.ei,
    dilution: session.dilution,
    temp_c: session.temp_c,
    dev_time_sec: session.dev_time_sec,
    steps_log: session.steps_log,
    notes: session.notes,
    rating: session.rating,
    developed_at: session.developed_at,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<SessionInput>) => setForm({ ...form, ...patch });
  const steps = Array.isArray(session.steps_log) ? session.steps_log : [];

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {session.film_manufacturer} {session.film_name} · {dateShort(session.developed_at)}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <Field label="Result">
            <Rating value={form.rating ?? 0} onChange={(rating) => set({ rating })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Roll / label">
              <Input className="h-12" value={form.roll_label ?? ""} onChange={(e) => set({ roll_label: e.target.value })} />
            </Field>
            <Field label="Camera">
              <Input className="h-12" value={form.camera ?? ""} onChange={(e) => set({ camera: e.target.value })} />
            </Field>
            <Field label="Format">
              <Input className="h-12" value={form.format ?? ""} onChange={(e) => set({ format: e.target.value })} />
            </Field>
            <Field label="Frames">
              <NumberInput value={form.frames ?? 0} onChange={(n) => set({ frames: Math.round(n) })} />
            </Field>
            <Field label="EI">
              <NumberInput value={form.ei ?? 0} onChange={(n) => set({ ei: Math.round(n) })} />
            </Field>
            <Field label="Temp °C">
              <NumberInput value={form.temp_c ?? 20} onChange={(temp_c) => set({ temp_c })} />
            </Field>
          </div>
          <Field label="Notes">
            <Textarea rows={4} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
          {steps.length > 0 && (
            <Field label="Steps as run">
              <ul className="text-sm">
                {steps.map((s, i) => (
                  <li key={i} className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans">{s.name}</span>
                    <span>
                      {mmss(s.actual_sec)} <span className="text-muted-foreground">/ {mmss(s.planned_sec)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Field>
          )}
          <ErrorNote>{error}</ErrorNote>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="destructive" className="h-12" disabled={busy} onClick={() => void run(() => deleteSessionApi(session.id))}>
            <Trash2 /> Delete
          </Button>
          <Button className="h-12" disabled={busy} onClick={() => void run(() => updateSessionApi(session.id, form))}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stats() {
  const stats = useLoad(() => filmStatsApi(), []);
  const films = useLoad(() => listFilmsApi(), []);
  const name = (id: number) => {
    const f = films.data?.find((x) => x.id === id);
    return f ? `${f.manufacturer} ${f.name}` : `Film #${id}`;
  };
  const ratings = new Map((stats.data?.ratings ?? []).map((r) => [r.film_id, r]));
  const totalRolls = (stats.data?.totals ?? []).reduce((n, t) => n + t.rolls, 0);

  return (
    <>
      <ErrorNote>{stats.error}</ErrorNote>
      {stats.data && stats.data.totals.length === 0 && <Empty>Stats appear once you've logged a roll.</Empty>}
      {stats.data && stats.data.totals.length > 0 && (
        <Section title={`${totalRolls} roll${totalRolls === 1 ? "" : "s"} developed`}>
          <ul className="grid gap-2">
            {stats.data.totals.map((t) => {
              const r = ratings.get(t.film_id);
              return (
                <li key={t.film_id} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{name(t.film_id)}</span>
                    {r && (
                      <span className="flex items-center gap-1 text-sm">
                        <Star className="size-4 fill-current" /> {round(r.avg_rating, 1)}
                        <span className="text-muted-foreground">({r.rated_rolls} rated)</span>
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground mt-1 grid grid-cols-3 gap-2 text-xs">
                    <span>
                      <b className="text-foreground text-lg">{t.rolls}</b> rolls
                    </span>
                    <span>
                      <b className="text-foreground text-lg">{t.frames}</b> frames
                    </span>
                    <span>
                      avg EI <b className="text-foreground">{Math.round(t.avg_ei)}</b>
                      <br />
                      last {dateShort(t.last_developed_at)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}
