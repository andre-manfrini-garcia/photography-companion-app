import { useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Empty, ErrorNote, Field, NumberInput, errMsg } from "@/components/lab";
import { useApp, useLoad } from "@/lib/app-context";
import {
  createBatchApi,
  deleteBatchApi,
  listBatchesApi,
  listDevelopersApi,
  updateBatchApi,
  useBatchApi,
  type Batch,
  type BatchInput,
} from "@/lib/api";
import { dateShort } from "@/lib/format";
import { cn } from "@/lib/utils";

type Kind = NonNullable<BatchInput["kind"]>;
const KINDS: { value: Kind; label: string }[] = [
  { value: "developer", label: "Developer" },
  { value: "stop", label: "Stop bath" },
  { value: "fixer", label: "Fixer" },
  { value: "bleach", label: "Bleach" },
  { value: "blix", label: "Blix" },
  { value: "stabilizer", label: "Stabilizer" },
  { value: "wetting", label: "Wetting agent" },
  { value: "c41_kit", label: "C-41 kit" },
  { value: "e6_kit", label: "E-6 kit" },
  { value: "other", label: "Other" },
];

/** Typical capacities per litre of working solution. Starting points; check your data sheet. */
const PRESETS: { label: string; kind: Kind; perLitre: number; days: number; comp: number }[] = [
  { label: "Rapid fixer 1+4", kind: "fixer", perLitre: 24, days: 60, comp: 0 },
  { label: "Acid stop bath", kind: "stop", perLitre: 15, days: 30, comp: 0 },
  { label: "Cs41 kit (2-bath)", kind: "c41_kit", perLitre: 24, days: 60, comp: 2 },
  { label: "Tetenal C-41 kit", kind: "c41_kit", perLitre: 12, days: 42, comp: 0 },
  { label: "E-6 3-bath kit", kind: "e6_kit", perLitre: 12, days: 28, comp: 0 },
  { label: "Wetting agent", kind: "wetting", perLitre: 0, days: 30, comp: 0 },
];

export function batchWarning(b: Batch): string | null {
  if (b.status === "ok") return null;
  const parts: string[] = [];
  if (b.capacity_rolls > 0) {
    const left = b.capacity_rolls - b.rolls_processed;
    parts.push(left <= 0 ? `capacity used (${b.rolls_processed}/${b.capacity_rolls} rolls)` : `${left} roll${left === 1 ? "" : "s"} left`);
  }
  if (b.days_left !== null) {
    parts.push(b.days_left <= 0 ? `past shelf life by ${-b.days_left} day${b.days_left === -1 ? "" : "s"}` : `${b.days_left} days left`);
  }
  return `${b.status === "exhausted" ? "Exhausted" : "Nearly done"}: ${parts.join(", ")}`;
}

function Meter({ pct, label }: { pct: number; label: string }) {
  return (
    <div>
      <div className="text-muted-foreground mb-1 flex justify-between text-xs">
        <span>{label}</span>
        <span>{Math.round(pct)}%</span>
      </div>
      <div className="bg-muted h-2.5 overflow-hidden rounded-full" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="bg-foreground h-full" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

export default function Chemistry() {
  const [showRetired, setShowRetired] = useState(false);
  const batches = useLoad(() => listBatchesApi({ include_retired: showRetired }), [showRetired]);
  const [editing, setEditing] = useState<{ id: number; form: BatchInput } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const { prefs } = useApp();

  const blank = (): BatchInput => ({
    chemical: "",
    kind: "fixer",
    developer_id: 0,
    volume_ml: Math.max(500, prefs.default_tank_ml),
    rolls_processed: 0,
    capacity_rolls: 0,
    shelf_life_days: 0,
    time_comp_pct_per_roll: 0,
    notes: "",
    retired: false,
  });

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showRetired} onCheckedChange={setShowRetired} /> Show retired
        </label>
        <Button className="h-12" onClick={() => setEditing({ id: 0, form: blank() })}>
          <Plus /> Mix a batch
        </Button>
      </div>
      <ErrorNote>{batches.error}</ErrorNote>
      {batches.data?.length === 0 && <Empty>No batches yet. Log a mixed fixer or kit to get capacity and expiry warnings.</Empty>}
      <ul className="grid gap-3">
        {batches.data?.map((b) => {
          const warning = batchWarning(b);
          return (
            <li key={b.id} className={cn("rounded-lg border p-3", b.status === "ok" ? "border-border" : "border-foreground border-2")}>
              <button
                type="button"
                className="w-full text-left"
                onClick={() =>
                  setEditing({
                    id: b.id,
                    form: {
                      chemical: b.chemical,
                      kind: b.kind || "other",
                      developer_id: b.developer_id,
                      mixed_at: b.mixed_at,
                      volume_ml: b.volume_ml,
                      rolls_processed: b.rolls_processed,
                      capacity_rolls: b.capacity_rolls,
                      shelf_life_days: b.shelf_life_days,
                      time_comp_pct_per_roll: b.time_comp_pct_per_roll,
                      notes: b.notes,
                      retired: b.retired,
                    },
                  })
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{b.chemical}</div>
                    <div className="text-muted-foreground text-xs">
                      {KINDS.find((k) => k.value === b.kind)?.label} · {b.volume_ml} ml · mixed {dateShort(b.mixed_at)} ({b.age_days} d)
                    </div>
                  </div>
                  {b.retired ? <Badge variant="outline">Retired</Badge> : <Badge variant={b.status === "ok" ? "outline" : "default"}>{b.status}</Badge>}
                </div>
                {warning && (
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                    <AlertTriangle className="size-4" /> {warning}
                  </p>
                )}
                <div className="mt-3 grid gap-2">
                  {b.capacity_pct !== null && <Meter pct={b.capacity_pct} label={`${b.rolls_processed} / ${b.capacity_rolls} rolls`} />}
                  {b.days_left !== null && (
                    <Meter pct={(100 * b.age_days) / Math.max(1, b.shelf_life_days)} label={`${b.age_days} / ${b.shelf_life_days} days`} />
                  )}
                </div>
                {b.time_comp_pct > 0 && (
                  <p className="mt-2 text-sm">Next roll: add {b.time_comp_pct}% to developer time.</p>
                )}
              </button>
              {!b.retired && (
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="outline"
                    className="h-12 flex-1"
                    disabled={busy === b.id}
                    onClick={async () => {
                      setBusy(b.id);
                      try {
                        await useBatchApi(b.id, 1);
                        batches.reload();
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    <Plus /> 1 roll
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && (
        <BatchDialog
          id={editing.id}
          initial={editing.form}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            batches.reload();
          }}
        />
      )}
    </>
  );
}

function BatchDialog({ id, initial, onClose, onSaved }: { id: number; initial: BatchInput; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const devs = useLoad(() => listDevelopersApi(), []);
  const set = (patch: Partial<BatchInput>) => setForm({ ...form, ...patch });
  const litres = (form.volume_ml ?? 1000) / 1000;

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
          <DialogTitle>{id ? form.chemical : "Mix a batch"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          {!id && (
            <Field label="Start from">
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <Button
                    key={p.label}
                    variant="outline"
                    size="sm"
                    className="h-10"
                    onClick={() =>
                      set({
                        chemical: p.label,
                        kind: p.kind,
                        capacity_rolls: Math.round(p.perLitre * litres),
                        shelf_life_days: p.days,
                        time_comp_pct_per_roll: p.comp,
                      })
                    }
                  >
                    {p.label}
                  </Button>
                ))}
                {devs.data
                  ?.filter((d) => !d.one_shot)
                  .map((d) => (
                    <Button
                      key={d.id}
                      variant="outline"
                      size="sm"
                      className="h-10"
                      onClick={() =>
                        set({
                          chemical: d.name,
                          kind: d.process === "c41" ? "c41_kit" : d.process === "e6" ? "e6_kit" : "developer",
                          developer_id: d.id,
                          capacity_rolls: Math.round(d.capacity_rolls_per_liter * litres),
                          shelf_life_days: d.shelf_life_days,
                        })
                      }
                    >
                      {d.name}
                    </Button>
                  ))}
              </div>
            </Field>
          )}
          <Field label="Chemical">
            <Input className="h-12" value={form.chemical ?? ""} onChange={(e) => set({ chemical: e.target.value })} />
          </Field>
          <Field label="Kind">
            <Select value={form.kind ?? "other"} onValueChange={(v) => set({ kind: v as Kind })}>
              <SelectTrigger className="h-12 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Volume (ml)">
              <NumberInput value={form.volume_ml ?? 1000} onChange={(n) => set({ volume_ml: Math.round(n) })} />
            </Field>
            <Field label="Rolls processed">
              <NumberInput value={form.rolls_processed ?? 0} onChange={(n) => set({ rolls_processed: Math.round(n) })} />
            </Field>
            <Field label="Capacity (rolls)" hint="0 = not tracked">
              <NumberInput value={form.capacity_rolls ?? 0} onChange={(n) => set({ capacity_rolls: Math.round(n) })} />
            </Field>
            <Field label="Shelf life (days)" hint="0 = not tracked">
              <NumberInput value={form.shelf_life_days ?? 0} onChange={(n) => set({ shelf_life_days: Math.round(n) })} />
            </Field>
          </div>
          <Field label="Time compensation per roll (%)" hint="C-41 kits: e.g. Cs41 adds ~2% developer time per roll already run.">
            <NumberInput value={form.time_comp_pct_per_roll ?? 0} onChange={(time_comp_pct_per_roll) => set({ time_comp_pct_per_roll })} />
          </Field>
          {/* Days-ago rather than a native date picker: its popup ignores the darkroom palette. */}
          <Field label="Mixed (days ago)" hint={dateShort(form.mixed_at ?? Date.now())}>
            <NumberInput
              value={Math.max(0, Math.floor((Date.now() - (form.mixed_at ?? Date.now())) / 86_400_000))}
              min={0}
              onChange={(days) => set({ mixed_at: Date.now() - Math.max(0, Math.round(days)) * 86_400_000 })}
            />
          </Field>
          <Field label="Notes">
            <Textarea rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
          {id > 0 && (
            <label className="flex min-h-12 items-center justify-between">
              <span>Retired (dumped)</span>
              <Switch checked={!!form.retired} onCheckedChange={(retired) => set({ retired })} />
            </label>
          )}
          <ErrorNote>{error}</ErrorNote>
        </div>
        <DialogFooter className="gap-2">
          {id > 0 && (
            <Button variant="destructive" className="h-12" disabled={busy} onClick={() => void run(() => deleteBatchApi(id))}>
              <Trash2 /> Delete
            </Button>
          )}
          <Button className="h-12" disabled={busy} onClick={() => void run(() => (id ? updateBatchApi(id, form) : createBatchApi(form)))}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
