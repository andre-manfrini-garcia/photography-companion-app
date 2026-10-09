import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Play, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, ErrorNote, Field, NumberInput, PageHeader, Segmented, errMsg, go } from "@/components/lab";
import { useLoad } from "@/lib/app-context";
import {
  createDeveloperApi,
  createFilmApi,
  createRecipeApi,
  createTemplateApi,
  deleteDeveloperApi,
  deleteFilmApi,
  deleteRecipeApi,
  deleteTemplateApi,
  listDevelopersApi,
  listFilmsApi,
  listRecipesApi,
  listTemplatesApi,
  updateDeveloperApi,
  updateFilmApi,
  updateRecipeApi,
  updateTemplateApi,
  type Developer,
  type DeveloperInput,
  type Film,
  type FilmInput,
  type Process,
  type ProcessTemplate,
  type Recipe,
  type RecipeInput,
  type TemplateInput,
  type TemplateStep,
} from "@/lib/api";
import { mmss, parseDuration, processLabel } from "@/lib/format";

type Sub = "films" | "developers" | "recipes" | "templates";
const SUBS: { value: Sub; label: string }[] = [
  { value: "recipes", label: "Recipes" },
  { value: "films", label: "Films" },
  { value: "developers", label: "Developers" },
  { value: "templates", label: "Steps" },
];
const PROCESS_OPTIONS: { value: Process; label: string }[] = [
  { value: "bw", label: "B&W" },
  { value: "c41", label: "C-41" },
  { value: "e6", label: "E-6" },
];

export default function LibraryPage({ rest }: { rest: string[] }) {
  const sub = (SUBS.find((s) => s.value === rest[0])?.value ?? "recipes") as Sub;
  return (
    <>
      <PageHeader title="Library" subtitle="Shared starting points plus your own. Shared items are read-only: duplicate to tweak." />
      <Segmented value={sub} onChange={(v) => go(`library/${v}`)} options={SUBS} className="mb-4" />
      {sub === "films" && <Films />}
      {sub === "developers" && <Developers />}
      {sub === "recipes" && <Recipes filmFilter={Number(rest[1]) || 0} />}
      {sub === "templates" && <Templates />}
    </>
  );
}

function Mine({ owner }: { owner: number }) {
  return owner ? <Badge variant="secondary">Mine</Badge> : null;
}

function Row({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="hover:bg-accent flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
        {children}
      </button>
    </li>
  );
}

function ListBox({ children }: { children: ReactNode }) {
  return <ul className="border-border divide-border divide-y rounded-lg border">{children}</ul>;
}

function SearchBar({ value, onChange, onAdd, addLabel }: { value: string; onChange: (v: string) => void; onAdd: () => void; addLabel: string }) {
  return (
    <div className="mb-3 flex gap-2">
      <div className="relative flex-1">
        <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input className="h-12 pl-9" placeholder="Search" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
      <Button className="h-12" onClick={onAdd}>
        <Plus /> {addLabel}
      </Button>
    </div>
  );
}

/** Edit dialog shell with save/delete and an error line. */
function EditDialog({
  title,
  open,
  onClose,
  onSave,
  onDelete,
  readOnly,
  onDuplicate,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  readOnly?: boolean;
  onDuplicate?: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <fieldset disabled={readOnly} className="grid gap-4">
          {children}
        </fieldset>
        <ErrorNote>{error}</ErrorNote>
        <DialogFooter className="gap-2">
          {readOnly ? (
            <>
              {onDuplicate && (
                <Button className="h-12" onClick={onDuplicate}>
                  <Copy /> Duplicate to edit
                </Button>
              )}
            </>
          ) : (
            <>
              {onDelete && (
                <Button variant="destructive" className="h-12" disabled={busy} onClick={() => void run(onDelete)}>
                  <Trash2 /> Delete
                </Button>
              )}
              <Button className="h-12" disabled={busy} onClick={() => void run(onSave)}>
                Save
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── films ─────────────────────────

const blankFilm: FilmInput = {
  name: "",
  manufacturer: "",
  process: "bw",
  iso: 400,
  formats: ["35mm", "120"],
  reciprocity_p: 1.3,
  reciprocity_threshold_sec: 1,
  reciprocity_table: [],
  reciprocity_notes: "",
  notes: "",
};

function Films() {
  const films = useLoad(() => listFilmsApi(), []);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: number; owner: number; form: FilmInput } | null>(null);
  const shown = (films.data ?? []).filter((f) => `${f.manufacturer} ${f.name}`.toLowerCase().includes(q.toLowerCase()));
  const open = (f: Film) =>
    setEditing({
      id: f.id,
      owner: f.owner_id,
      form: { ...f, formats: f.formats, reciprocity_table: f.reciprocity_table ?? [] },
    });

  return (
    <>
      <SearchBar value={q} onChange={setQ} onAdd={() => setEditing({ id: 0, owner: 1, form: { ...blankFilm } })} addLabel="Film" />
      <ErrorNote>{films.error}</ErrorNote>
      <ListBox>
        {shown.map((f) => (
          <Row key={f.id} onClick={() => open(f)}>
            <div className="flex-1">
              <div className="font-medium">
                {f.manufacturer} {f.name}
              </div>
              <div className="text-muted-foreground text-xs">
                {processLabel(f.process)} · ISO {f.iso} · {f.formats.join(", ")} · p {f.reciprocity_p}
              </div>
            </div>
            <Mine owner={f.owner_id} />
          </Row>
        ))}
      </ListBox>
      {editing && (
        <EditDialog
          title={editing.id ? `${editing.form.manufacturer} ${editing.form.name}` : "New film"}
          open
          readOnly={editing.id > 0 && editing.owner === 0}
          onDuplicate={() => setEditing({ id: 0, owner: 1, form: { ...editing.form, name: `${editing.form.name} (mine)` } })}
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (editing.id) await updateFilmApi(editing.id, editing.form);
            else await createFilmApi(editing.form);
            films.reload();
          }}
          onDelete={
            editing.id
              ? async () => {
                  await deleteFilmApi(editing.id);
                  films.reload();
                }
              : undefined
          }
        >
          <FilmForm form={editing.form} onChange={(form) => setEditing({ ...editing, form })} />
        </EditDialog>
      )}
    </>
  );
}

function FilmForm({ form, onChange }: { form: FilmInput; onChange: (f: FilmInput) => void }) {
  const set = (patch: Partial<FilmInput>) => onChange({ ...form, ...patch });
  const table = (form.reciprocity_table as { metered: number; corrected: number }[] | undefined) ?? [];
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Manufacturer">
          <Input className="h-12" value={form.manufacturer ?? ""} onChange={(e) => set({ manufacturer: e.target.value })} />
        </Field>
        <Field label="Name">
          <Input className="h-12" value={form.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
        </Field>
      </div>
      <Field label="Process">
        <Segmented value={(form.process ?? "bw") as Process} onChange={(process) => set({ process })} options={PROCESS_OPTIONS} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Box ISO">
          <NumberInput value={form.iso ?? 100} onChange={(iso) => set({ iso: Math.round(iso) })} />
        </Field>
        <Field label="Formats" hint="comma separated">
          <Input
            className="h-12"
            value={(form.formats ?? []).join(", ")}
            onChange={(e) => set({ formats: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
          />
        </Field>
        <Field label="Reciprocity p" hint="corrected = metered ^ p">
          <NumberInput value={form.reciprocity_p ?? 1.3} onChange={(reciprocity_p) => set({ reciprocity_p })} step="0.01" />
        </Field>
        <Field label="From (s)" hint="no correction below">
          <NumberInput
            value={form.reciprocity_threshold_sec ?? 1}
            onChange={(reciprocity_threshold_sec) => set({ reciprocity_threshold_sec })}
          />
        </Field>
      </div>
      <Field label="Manufacturer table" hint="One point per line: metered → corrected seconds, e.g. 10 50">
        <Textarea
          rows={3}
          defaultValue={table.map((p) => `${p.metered} ${p.corrected}`).join("\n")}
          onChange={(e) =>
            set({
              reciprocity_table: e.target.value
                .split("\n")
                .map((l) => l.trim().split(/[\s,→>-]+/).map(Number))
                .filter((p) => p.length === 2 && p.every((n) => Number.isFinite(n) && n > 0))
                .map(([metered, corrected]) => ({ metered, corrected }))
                .sort((a, b) => a.metered - b.metered),
            })
          }
        />
      </Field>
      <Field label="Notes">
        <Textarea rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </>
  );
}

// ───────────────────────── developers ─────────────────────────

const blankDeveloper: DeveloperInput = {
  name: "",
  manufacturer: "",
  process: "bw",
  dilutions: ["stock"],
  one_shot: true,
  capacity_rolls_per_liter: 0,
  shelf_life_days: 0,
  notes: "",
};

function Developers() {
  const devs = useLoad(() => listDevelopersApi(), []);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: number; owner: number; form: DeveloperInput } | null>(null);
  const shown = (devs.data ?? []).filter((d) => `${d.manufacturer} ${d.name}`.toLowerCase().includes(q.toLowerCase()));
  const open = (d: Developer) => setEditing({ id: d.id, owner: d.owner_id, form: { ...d } });

  return (
    <>
      <SearchBar value={q} onChange={setQ} onAdd={() => setEditing({ id: 0, owner: 1, form: { ...blankDeveloper } })} addLabel="Developer" />
      <ErrorNote>{devs.error}</ErrorNote>
      <ListBox>
        {shown.map((d) => (
          <Row key={d.id} onClick={() => open(d)}>
            <div className="flex-1">
              <div className="font-medium">
                {d.name} <span className="text-muted-foreground font-normal">· {d.manufacturer}</span>
              </div>
              <div className="text-muted-foreground text-xs">
                {processLabel(d.process)} · {d.dilutions.join(", ")}
                {d.one_shot ? " · one-shot" : d.capacity_rolls_per_liter ? ` · ${d.capacity_rolls_per_liter} rolls/L` : ""}
              </div>
            </div>
            <Mine owner={d.owner_id} />
          </Row>
        ))}
      </ListBox>
      {editing && (
        <EditDialog
          title={editing.id ? editing.form.name ?? "Developer" : "New developer"}
          open
          readOnly={editing.id > 0 && editing.owner === 0}
          onDuplicate={() => setEditing({ id: 0, owner: 1, form: { ...editing.form, name: `${editing.form.name} (mine)` } })}
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (editing.id) await updateDeveloperApi(editing.id, editing.form);
            else await createDeveloperApi(editing.form);
            devs.reload();
          }}
          onDelete={
            editing.id
              ? async () => {
                  await deleteDeveloperApi(editing.id);
                  devs.reload();
                }
              : undefined
          }
        >
          <DeveloperForm form={editing.form} onChange={(form) => setEditing({ ...editing, form })} />
        </EditDialog>
      )}
    </>
  );
}

function DeveloperForm({ form, onChange }: { form: DeveloperInput; onChange: (f: DeveloperInput) => void }) {
  const set = (patch: Partial<DeveloperInput>) => onChange({ ...form, ...patch });
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <Input className="h-12" value={form.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Manufacturer">
          <Input className="h-12" value={form.manufacturer ?? ""} onChange={(e) => set({ manufacturer: e.target.value })} />
        </Field>
      </div>
      <Field label="Process">
        <Segmented value={(form.process ?? "bw") as Process} onChange={(process) => set({ process })} options={PROCESS_OPTIONS} />
      </Field>
      <Field label="Dilutions" hint="comma separated, e.g. stock, 1+1, 1+3">
        <Input
          className="h-12"
          value={(form.dilutions ?? []).join(", ")}
          onChange={(e) => set({ dilutions: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
        />
      </Field>
      <div className="flex min-h-12 items-center justify-between">
        <span>One-shot</span>
        <Switch checked={!!form.one_shot} onCheckedChange={(one_shot) => set({ one_shot })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Capacity (rolls / litre)" hint="0 = not tracked">
          <NumberInput value={form.capacity_rolls_per_liter ?? 0} onChange={(n) => set({ capacity_rolls_per_liter: Math.round(n) })} />
        </Field>
        <Field label="Shelf life mixed (days)">
          <NumberInput value={form.shelf_life_days ?? 0} onChange={(n) => set({ shelf_life_days: Math.round(n) })} />
        </Field>
      </div>
      <Field label="Notes">
        <Textarea rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </>
  );
}

// ───────────────────────── recipes ─────────────────────────

function Recipes({ filmFilter }: { filmFilter: number }) {
  const recipes = useLoad(() => listRecipesApi(), []);
  const films = useLoad(() => listFilmsApi(), []);
  const devs = useLoad(() => listDevelopersApi(), []);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: number; owner: number; form: RecipeInput } | null>(null);
  const shown = (recipes.data ?? []).filter(
    (r) =>
      (!filmFilter || r.film_id === filmFilter) &&
      `${r.film_manufacturer} ${r.film_name} ${r.developer_name} ${r.dilution} ${r.ei}`.toLowerCase().includes(q.toLowerCase()),
  );
  const toForm = (r: Recipe): RecipeInput => ({
    film_id: r.film_id,
    developer_id: r.developer_id,
    dilution: r.dilution,
    ei: r.ei,
    temp_c: r.temp_c,
    time_sec: r.time_sec,
    agitation: r.agitation,
    agitation_initial_sec: r.agitation_initial_sec,
    agitation_interval_sec: r.agitation_interval_sec,
    agitation_duration_sec: r.agitation_duration_sec,
    notes: r.notes,
  });
  const blank = (): RecipeInput => ({
    film_id: filmFilter || films.data?.[0]?.id || 1,
    developer_id: devs.data?.[0]?.id ?? 1,
    dilution: "stock",
    ei: 400,
    temp_c: 20,
    time_sec: 600,
    agitation: "First 30 s continuous, then 10 s every minute",
    agitation_initial_sec: 30,
    agitation_interval_sec: 60,
    agitation_duration_sec: 10,
    notes: "",
  });

  return (
    <>
      <SearchBar value={q} onChange={setQ} onAdd={() => setEditing({ id: 0, owner: 1, form: blank() })} addLabel="Recipe" />
      {filmFilter > 0 && (
        <Button variant="link" className="mb-2 px-0" onClick={() => go("library/recipes")}>
          Showing one film — show all
        </Button>
      )}
      <ErrorNote>{recipes.error}</ErrorNote>
      {shown.length === 0 && !recipes.loading && <Empty>No recipes match.</Empty>}
      <ListBox>
        {shown.map((r) => (
          <li key={r.id} className="flex items-center gap-2 px-3 py-2">
            <button
              type="button"
              className="flex min-h-12 flex-1 flex-col items-start text-left"
              onClick={() => setEditing({ id: r.id, owner: r.owner_id, form: toForm(r) })}
            >
              <span className="font-medium">
                {r.film_manufacturer} {r.film_name} @ EI {r.ei}
              </span>
              <span className="text-muted-foreground text-xs">
                {r.developer_name} {r.dilution} · {mmss(r.time_sec)} @ {r.temp_c}°C {r.notes && `· ${r.notes}`}
              </span>
            </button>
            <Mine owner={r.owner_id} />
            <Button size="icon" className="size-12" aria-label="Develop with this recipe" onClick={() => go(`develop/setup/${r.id}`)}>
              <Play />
            </Button>
          </li>
        ))}
      </ListBox>
      {editing && (
        <EditDialog
          title={editing.id ? "Recipe" : "New recipe"}
          open
          readOnly={editing.id > 0 && editing.owner === 0}
          onDuplicate={() => setEditing({ id: 0, owner: 1, form: { ...editing.form } })}
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (editing.id) await updateRecipeApi(editing.id, editing.form);
            else await createRecipeApi(editing.form);
            recipes.reload();
          }}
          onDelete={
            editing.id
              ? async () => {
                  await deleteRecipeApi(editing.id);
                  recipes.reload();
                }
              : undefined
          }
        >
          <RecipeForm form={editing.form} films={films.data ?? []} developers={devs.data ?? []} onChange={(form) => setEditing({ ...editing, form })} />
        </EditDialog>
      )}
    </>
  );
}

function RecipeForm({
  form,
  films,
  developers,
  onChange,
}: {
  form: RecipeInput;
  films: Film[];
  developers: Developer[];
  onChange: (f: RecipeInput) => void;
}) {
  const set = (patch: Partial<RecipeInput>) => onChange({ ...form, ...patch });
  const dev = developers.find((d) => d.id === form.developer_id);
  const [timeText, setTimeText] = useState(mmss(form.time_sec ?? 0));
  return (
    <>
      <Field label="Film">
        <Select value={String(form.film_id)} onValueChange={(v) => set({ film_id: Number(v) })}>
          <SelectTrigger className="h-12 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {films.map((f) => (
              <SelectItem key={f.id} value={String(f.id)}>
                {f.manufacturer} {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Developer">
        <Select value={String(form.developer_id)} onValueChange={(v) => set({ developer_id: Number(v) })}>
          <SelectTrigger className="h-12 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {developers.map((d) => (
              <SelectItem key={d.id} value={String(d.id)}>
                {d.name} ({d.manufacturer})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Dilution">
        <Input className="h-12" value={form.dilution ?? ""} onChange={(e) => set({ dilution: e.target.value })} />
        {dev && (
          <div className="flex flex-wrap gap-1.5">
            {dev.dilutions.map((d) => (
              <Button key={d} type="button" size="sm" variant="outline" onClick={() => set({ dilution: d })}>
                {d}
              </Button>
            ))}
          </div>
        )}
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="EI">
          <NumberInput value={form.ei ?? 100} onChange={(n) => set({ ei: Math.round(n) })} />
        </Field>
        <Field label="Temp °C">
          <NumberInput value={form.temp_c ?? 20} onChange={(temp_c) => set({ temp_c })} />
        </Field>
        <Field label="Time (m:ss)">
          <Input
            className="h-12 text-lg"
            value={timeText}
            onChange={(e) => {
              setTimeText(e.target.value);
              const s = parseDuration(e.target.value);
              if (s) set({ time_sec: s });
            }}
          />
        </Field>
      </div>
      <AgitationFields
        initial={form.agitation_initial_sec ?? 30}
        interval={form.agitation_interval_sec ?? 60}
        duration={form.agitation_duration_sec ?? 10}
        onChange={(a) => set(a)}
      />
      <Field label="Agitation note">
        <Input className="h-12" value={form.agitation ?? ""} onChange={(e) => set({ agitation: e.target.value })} />
      </Field>
      <Field label="Notes">
        <Textarea rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </>
  );
}

function AgitationFields({
  initial,
  interval,
  duration,
  onChange,
}: {
  initial: number;
  interval: number;
  duration: number;
  onChange: (a: { agitation_initial_sec: number; agitation_interval_sec: number; agitation_duration_sec: number }) => void;
}) {
  const emit = (patch: Partial<{ i: number; e: number; d: number }>) =>
    onChange({
      agitation_initial_sec: patch.i ?? initial,
      agitation_interval_sec: patch.e ?? interval,
      agitation_duration_sec: patch.d ?? duration,
    });
  return (
    <div className="grid grid-cols-3 gap-3">
      <Field label="First (s)" hint="-1 = whole step">
        <NumberInput value={initial} onChange={(i) => emit({ i: Math.round(i) })} />
      </Field>
      <Field label="Every (s)">
        <NumberInput value={interval} onChange={(e) => emit({ e: Math.round(e) })} />
      </Field>
      <Field label="For (s)">
        <NumberInput value={duration} onChange={(d) => emit({ d: Math.round(d) })} />
      </Field>
    </div>
  );
}

// ───────────────────────── step templates ─────────────────────────

function Templates() {
  const templates = useLoad(() => listTemplatesApi(), []);
  const [editing, setEditing] = useState<{ id: number; owner: number; form: TemplateInput } | null>(null);
  const grouped = useMemo(() => {
    const g: Record<string, ProcessTemplate[]> = {};
    for (const t of templates.data ?? []) (g[t.process] ??= []).push(t);
    return g;
  }, [templates.data]);
  const open = (t: ProcessTemplate) =>
    setEditing({ id: t.id, owner: t.owner_id, form: { name: t.name, process: t.process, steps: t.steps, is_default: t.is_default } });

  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button
          className="h-12"
          onClick={() =>
            setEditing({
              id: 0,
              owner: 1,
              form: { name: "My process", process: "bw", is_default: false, steps: [...(templates.data?.[0]?.steps ?? [])] },
            })
          }
        >
          <Plus /> Template
        </Button>
      </div>
      <ErrorNote>{templates.error}</ErrorNote>
      {Object.entries(grouped).map(([process, list]) => (
        <div key={process} className="mb-4">
          <h3 className="text-muted-foreground mb-2 text-sm font-semibold">{processLabel(process)}</h3>
          <ListBox>
            {list.map((t) => (
              <Row key={t.id} onClick={() => open(t)}>
                <div className="flex-1">
                  <div className="font-medium">{t.name}</div>
                  <div className="text-muted-foreground text-xs">{t.steps.map((s) => s.name).join(" → ")}</div>
                </div>
                {t.is_default && <Badge variant="outline">Default</Badge>}
                <Mine owner={t.owner_id} />
              </Row>
            ))}
          </ListBox>
        </div>
      ))}
      {editing && (
        <EditDialog
          title={editing.form.name}
          open
          readOnly={editing.id > 0 && editing.owner === 0}
          onDuplicate={() => setEditing({ id: 0, owner: 1, form: { ...editing.form, name: `${editing.form.name} (mine)`, is_default: true } })}
          onClose={() => setEditing(null)}
          onSave={async () => {
            if (editing.id) await updateTemplateApi(editing.id, editing.form);
            else await createTemplateApi(editing.form);
            templates.reload();
          }}
          onDelete={
            editing.id
              ? async () => {
                  await deleteTemplateApi(editing.id);
                  templates.reload();
                }
              : undefined
          }
        >
          <TemplateForm form={editing.form} onChange={(form) => setEditing({ ...editing, form })} />
        </EditDialog>
      )}
    </>
  );
}

function TemplateForm({ form, onChange }: { form: TemplateInput; onChange: (f: TemplateInput) => void }) {
  const set = (patch: Partial<TemplateInput>) => onChange({ ...form, ...patch });
  const setStep = (i: number, patch: Partial<TemplateStep>) =>
    set({ steps: form.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: number) => {
    const steps = [...form.steps];
    const [s] = steps.splice(i, 1);
    steps.splice(i + d, 0, s!);
    set({ steps });
  };
  return (
    <>
      <Field label="Name">
        <Input className="h-12" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Process">
        <Segmented value={(form.process ?? "bw") as Process} onChange={(process) => set({ process })} options={PROCESS_OPTIONS} />
      </Field>
      <div className="flex min-h-12 items-center justify-between">
        <span>Use by default for this process</span>
        <Switch checked={!!form.is_default} onCheckedChange={(is_default) => set({ is_default })} />
      </div>
      {form.steps.map((s, i) => (
        <div key={i} className="border-border grid gap-3 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <Input className="h-11 flex-1 font-medium" value={s.name} onChange={(e) => setStep(i, { name: e.target.value })} />
            <Button size="icon" variant="outline" className="size-11" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button size="icon" variant="outline" className="size-11" aria-label="Move down" disabled={i === form.steps.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button size="icon" variant="outline" className="size-11" aria-label="Remove step" onClick={() => set({ steps: form.steps.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={s.is_dev ? "Time (from recipe)" : "Time (m:ss)"}>
              <Input
                className="h-11"
                defaultValue={mmss(s.duration_sec)}
                disabled={s.is_dev}
                onChange={(e) => {
                  const d = parseDuration(e.target.value);
                  if (d) setStep(i, { duration_sec: d });
                }}
              />
            </Field>
            <div className="flex items-end justify-between gap-2 pb-2">
              <span className="text-sm">Developer step</span>
              <Switch checked={s.is_dev} onCheckedChange={(is_dev) => setStep(i, { is_dev })} />
            </div>
          </div>
          <AgitationFields
            initial={s.agitation_initial_sec}
            interval={s.agitation_interval_sec}
            duration={s.agitation_duration_sec}
            onChange={(a) => setStep(i, a)}
          />
        </div>
      ))}
      <Button
        variant="outline"
        className="h-12"
        onClick={() =>
          set({
            steps: [
              ...form.steps,
              {
                key: `step${Date.now()}`,
                name: "New step",
                duration_sec: 60,
                agitation_initial_sec: 0,
                agitation_interval_sec: 0,
                agitation_duration_sec: 0,
                is_dev: false,
              },
            ],
          })
        }
      >
        <Plus /> Add step
      </Button>
    </>
  );
}

