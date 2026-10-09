import { useEffect, useMemo, useState } from "react";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, Field, NumberInput, PageHeader, Section, Segmented, Stat, errMsg, go } from "@/components/lab";
import { RunTimer } from "@/components/run-timer";
import { useApp, useLoad } from "@/lib/app-context";
import {
  dofApi,
  isOffline,
  listDevelopersApi,
  listFilmsApi,
  reciprocityApi,
  type DofResult,
  type Film,
} from "@/lib/api";
import {
  APERTURES,
  COC,
  FILTERS,
  FORMATS,
  SUNNY_CONDITIONS,
  apertureFor,
  bellows,
  dilute,
  dofOffline,
  evAtIso,
  evFrom,
  fstopTime,
  nearestShutter,
  parseDilution,
  reciprocityOffline,
  shutterFor,
  testStrip,
  type Format,
} from "@/lib/calc";
import { exposureTime, metres, parseDuration, round } from "@/lib/format";
import { newTimer, type TimerState } from "@/lib/timer";

type Sub = "reciprocity" | "dof" | "exposure" | "dilution" | "print";
const SUBS: { value: Sub; label: string }[] = [
  { value: "reciprocity", label: "Reciprocity" },
  { value: "dof", label: "DOF" },
  { value: "exposure", label: "Exposure" },
  { value: "dilution", label: "Dilution" },
  { value: "print", label: "Print" },
];

export default function CalculatorsPage({ rest }: { rest: string[] }) {
  const sub = (SUBS.find((s) => s.value === rest[0])?.value ?? "reciprocity") as Sub;
  return (
    <>
      <PageHeader title="Calculators" />
      <Segmented
        value={sub}
        onChange={(v) => go(`calculators/${v}`)}
        options={SUBS}
        className="mb-5"
        itemClassName="px-0.5 text-[0.8rem] sm:px-2 sm:text-sm"
      />
      {sub === "reciprocity" && <Reciprocity />}
      {sub === "dof" && <DepthOfField />}
      {sub === "exposure" && <Exposure />}
      {sub === "dilution" && <Dilution />}
      {sub === "print" && <Print />}
    </>
  );
}

function OfflineBadge({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <Badge variant="outline" className="gap-1">
      <WifiOff className="size-3" /> calculated on device
    </Badge>
  );
}

/** Debounced server call with an on-device fallback when the network is down. */
function useServerCalc<T>(key: string, server: () => Promise<T>, local: () => T, valid: boolean) {
  const [result, setResult] = useState<T | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!valid) {
      setResult(null);
      return;
    }
    let alive = true;
    const id = window.setTimeout(() => {
      server()
        .then((r) => {
          if (!alive) return;
          setResult(r);
          setOffline(false);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!alive) return;
          if (isOffline(e)) {
            setResult(local());
            setOffline(true);
            setError(null);
          } else setError(errMsg(e));
        });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, valid]);
  return { result, offline, error };
}

// ───────────────────────── reciprocity ─────────────────────────

function Reciprocity() {
  const films = useLoad(() => listFilmsApi(), []);
  const [filmId, setFilmId] = useState<number>(1);
  const [metered, setMetered] = useState("30");
  const [customP, setCustomP] = useState(1.3);
  const film: Film | undefined = films.data?.find((f) => f.id === filmId);
  const custom = filmId === 0;
  const seconds = parseDuration(metered);
  const valid = seconds !== null && seconds > 0 && (custom || !!film);

  const { result, offline, error } = useServerCalc(
    `${filmId}|${seconds}|${customP}`,
    () =>
      reciprocityApi(
        custom ? { metered_sec: seconds!, p: customP, threshold_sec: 1 } : { metered_sec: seconds!, film_id: filmId },
      ),
    () => {
      const p = custom ? customP : film!.reciprocity_p;
      const th = custom ? 1 : film!.reciprocity_threshold_sec;
      const r = reciprocityOffline(seconds!, p, th, custom ? [] : film!.reciprocity_table ?? []);
      return { ...r, metered_sec: seconds!, p, threshold_sec: th, film_name: film?.name ?? null, notes: film?.reciprocity_notes ?? null };
    },
    valid,
  );

  return (
    <div className="grid gap-4">
      <Field label="Film">
        <Select value={String(filmId)} onValueChange={(v) => setFilmId(Number(v))}>
          <SelectTrigger className="h-12 w-full text-base">
            <SelectValue placeholder="Choose a film" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="0">Custom exponent…</SelectItem>
            {films.data?.map((f) => (
              <SelectItem key={f.id} value={String(f.id)}>
                {f.manufacturer} {f.name} (p {f.reciprocity_p})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {custom && (
        <Field label="Schwarzschild exponent p" hint="corrected = metered ^ p, for metered times over 1 s">
          <NumberInput value={customP} onChange={setCustomP} step="0.01" />
        </Field>
      )}
      <Field label="Metered time" hint="Seconds, or m:ss — e.g. 30, 2:30, 4m">
        <Input className="h-12 text-lg" inputMode="decimal" value={metered} onChange={(e) => setMetered(e.target.value)} />
      </Field>
      <ErrorNote>{films.error ?? error}</ErrorNote>
      {result && (
        <div className="grid gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Corrected exposure</h2>
            <OfflineBadge show={offline} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat big label={`Formula (p ${round(result.p, 2)})`} value={exposureTime(result.formula_sec)} />
            <Stat label="Added" value={`+${round(result.formula_stops, 1)} stops`} />
            {result.table_sec !== null && <Stat big label="Manufacturer table" value={exposureTime(result.table_sec)} />}
          </div>
          {result.notes && <p className="text-muted-foreground text-sm">{result.notes}</p>}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── depth of field ─────────────────────────

function DepthOfField() {
  const [focal, setFocal] = useState(50);
  const [aperture, setAperture] = useState(8);
  const [distance, setDistance] = useState(3);
  const [format, setFormat] = useState<Format>("35mm");
  const [coc, setCoc] = useState(0);
  const valid = focal > 0 && aperture > 0 && distance > 0;
  const { result, offline, error } = useServerCalc<DofResult>(
    `${focal}|${aperture}|${distance}|${format}|${coc}`,
    () => dofApi({ focal_mm: focal, aperture, distance_m: distance, format, coc_mm: coc }),
    () => dofOffline(focal, aperture, distance, format, coc),
    valid,
  );

  return (
    <div className="grid gap-4">
      <Field label="Format">
        <Segmented value={format} onChange={setFormat} options={FORMATS.map((f) => ({ value: f, label: f }))} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Focal length (mm)">
          <NumberInput value={focal} onChange={setFocal} min={1} />
        </Field>
        <Field label="Aperture (f/)">
          <NumberInput value={aperture} onChange={setAperture} min={0.7} />
        </Field>
        <Field label="Subject distance (m)">
          <NumberInput value={distance} onChange={setDistance} min={0.01} />
        </Field>
        <Field label="Circle of confusion (mm)" hint={`0 = ${COC[format]} for ${format}`}>
          <NumberInput value={coc} onChange={setCoc} min={0} step="0.001" />
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {result && (
        <div className="grid gap-3">
          <div className="flex justify-end">
            <OfflineBadge show={offline} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat big label="Near limit" value={metres(result.near_m)} />
            <Stat big label="Far limit" value={metres(result.far_m)} />
            <Stat label="Total depth of field" value={result.far_is_infinity ? "∞" : metres(result.total_m)} />
            <Stat label="Hyperfocal distance" value={metres(result.hyperfocal_m)} />
          </div>
          <p className="text-muted-foreground text-sm">
            Focus at {metres(result.hyperfocal_m)} and everything from {metres(result.hyperfocal_m / 2)} to infinity is
            acceptably sharp (CoC {result.coc_mm} mm).
          </p>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── exposure helpers ─────────────────────────

function Exposure() {
  const [iso, setIso] = useState(400);
  const [condition, setCondition] = useState<(typeof SUNNY_CONDITIONS)[number]["key"]>("sunny");
  const cond = SUNNY_CONDITIONS.find((c) => c.key === condition)!;
  const base = 1 / iso;
  // Equivalent pairs at the same EV as (cond.aperture, 1/ISO).
  const ev = evFrom(cond.aperture, base);
  const pairs = APERTURES.filter((n) => n >= 2 && n <= 22).map((n) => ({ n, t: nearestShutter(shutterFor(ev, n)) }));

  const [evN, setEvN] = useState(8);
  const [evT, setEvT] = useState("1/125");
  const t = parseShutter(evT);
  const [targetEv, setTargetEv] = useState(12);
  const [targetN, setTargetN] = useState(8);

  const [focal, setFocal] = useState(150);
  const [extension, setExtension] = useState(200);
  const [bMetered, setBMetered] = useState("1");
  const b = bellows(focal, extension);
  const bm = parseDuration(bMetered) ?? (parseShutter(bMetered) || 0);

  const [filterIdx, setFilterIdx] = useState(2);
  const [fMetered, setFMetered] = useState("1/125");
  const filter = FILTERS[filterIdx]!;
  const fm = parseShutter(fMetered);

  return (
    <div className="grid gap-2">
      <Section title="Sunny 16">
        <div className="grid gap-3">
          <Field label="Film ISO">
            <NumberInput value={iso} onChange={setIso} min={1} />
          </Field>
          <Field label="Light">
            <Select value={condition} onValueChange={(v) => setCondition(v as typeof condition)}>
              <SelectTrigger className="h-12 w-full text-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUNNY_CONDITIONS.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label} — f/{c.aperture}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Stat big label="Exposure" value={`f/${cond.aperture} @ ${exposureTime(nearestShutter(base))}`} />
          <div className="flex flex-wrap gap-2">
            {pairs.map((p) => (
              <Badge key={p.n} variant="outline" className="text-sm">
                f/{p.n} · {exposureTime(p.t)}
              </Badge>
            ))}
          </div>
        </div>
      </Section>

      <Section title="EV ↔ aperture / shutter">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Aperture (f/)">
              <NumberInput value={evN} onChange={setEvN} min={0.7} />
            </Field>
            <Field label="Shutter" hint="1/125, 0.5, 2">
              <Input className="h-12 text-lg" value={evT} onChange={(e) => setEvT(e.target.value)} />
            </Field>
          </div>
          {t > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <Stat label="EV at ISO 100" value={round(evFrom(evN, t), 1)} />
              <Stat label={`EV at ISO ${iso}`} value={round(evAtIso(evFrom(evN, t), iso), 1)} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target EV (ISO 100)">
              <NumberInput value={targetEv} onChange={setTargetEv} />
            </Field>
            <Field label="At aperture (f/)">
              <NumberInput value={targetN} onChange={setTargetN} min={0.7} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Shutter" value={exposureTime(shutterFor(targetEv, targetN))} />
            <Stat label="Or, at 1/125" value={`f/${round(apertureFor(targetEv, 1 / 125), 1)}`} />
          </div>
        </div>
      </Section>

      <Section title="Bellows extension">
        <div className="grid gap-3">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Focal (mm)">
              <NumberInput value={focal} onChange={setFocal} min={1} />
            </Field>
            <Field label="Extension (mm)" hint="lens to film">
              <NumberInput value={extension} onChange={setExtension} min={1} />
            </Field>
            <Field label="Metered">
              <Input className="h-12 text-lg" value={bMetered} onChange={(e) => setBMetered(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Factor" value={`×${round(b.factor, 2)} (+${round(b.stops, 1)} stops)`} />
            <Stat label="Corrected" value={bm > 0 ? exposureTime(bm * b.factor) : "—"} />
          </div>
        </div>
      </Section>

      <Section title="Filter factor">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Filter">
              <Select value={String(filterIdx)} onValueChange={(v) => setFilterIdx(Number(v))}>
                <SelectTrigger className="h-12 w-full text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FILTERS.map((f, i) => (
                    <SelectItem key={f.name} value={String(i)}>
                      {f.name} ×{f.factor}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Metered">
              <Input className="h-12 text-lg" value={fMetered} onChange={(e) => setFMetered(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Adds" value={`+${round(Math.log2(filter.factor), 1)} stops`} />
            <Stat label="Corrected" value={fm > 0 ? exposureTime(fm * filter.factor) : "—"} />
          </div>
          <p className="text-muted-foreground text-xs">Long results? Run them through Reciprocity too.</p>
        </div>
      </Section>
    </div>
  );
}

function parseShutter(text: string): number {
  const t = text.trim();
  const frac = t.match(/^1\/(\d+(?:\.\d+)?)$/);
  if (frac) return 1 / Number(frac[1]);
  const n = Number(t.replace(/s$/, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// ───────────────────────── dilution ─────────────────────────

function Dilution() {
  const { prefs } = useApp();
  const devs = useLoad(() => listDevelopersApi(), []);
  const [ratio, setRatio] = useState("1+50");
  const [total, setTotal] = useState(prefs.default_tank_ml);
  const parts = parseDilution(ratio);
  const out = parts ? dilute(total, parts.a, parts.b) : null;
  const quick = useMemo(() => {
    const set = new Set<string>();
    devs.data?.forEach((d) => d.dilutions.forEach((x) => parseDilution(x) && x.includes("+") && set.add(x.replace(/.*\((.*)\)/, "$1"))));
    return [...set].slice(0, 10);
  }, [devs.data]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dilution" hint="A+B — concentrate + water">
          <Input className="h-12 text-lg" value={ratio} onChange={(e) => setRatio(e.target.value)} />
        </Field>
        <Field label="Total volume (ml)">
          <NumberInput value={total} onChange={setTotal} min={1} />
        </Field>
      </div>
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <Button key={q} variant="outline" size="sm" className="h-10" onClick={() => setRatio(q)}>
              {q}
            </Button>
          ))}
        </div>
      )}
      {out ? (
        <div className="grid grid-cols-2 gap-3">
          <Stat big label="Concentrate" value={`${round(out.concentrate, 1)} ml`} />
          <Stat big label="Water" value={`${round(out.water, 1)} ml`} />
        </div>
      ) : (
        <ErrorNote>Write the dilution as 1+50, 1:31 or "stock".</ErrorNote>
      )}
      <p className="text-muted-foreground text-sm">
        Check the developer's minimum stock per roll (e.g. Rodinal wants ~10 ml concentrate per roll; HC-110 ~6 ml).
      </p>
    </div>
  );
}

// ───────────────────────── darkroom printing ─────────────────────────

const STRIP_INCREMENTS = [
  { value: "0.1667", label: "1/6" },
  { value: "0.25", label: "1/4" },
  { value: "0.3333", label: "1/3" },
  { value: "0.5", label: "1/2" },
];

function Print() {
  const { prefs } = useApp();
  const [base, setBase] = useState(8);
  const [adjust, setAdjust] = useState(0);
  const [increment, setIncrement] = useState("0.3333");
  const [count, setCount] = useState(6);
  const [timer, setTimer] = useState<TimerState | null>(null);
  const exposure = fstopTime(base, adjust);
  const strips = testStrip(base, Number(increment), count);
  const opts = { sound: prefs.sound, vibration: prefs.vibration, keepAwake: prefs.keep_awake };

  const runExposure = () =>
    setTimer(
      newTimer([
        { key: "expose", name: "Expose", duration_sec: round(exposure, 1), agitation_initial_sec: 0, agitation_interval_sec: 0, agitation_duration_sec: 0, is_dev: false },
      ]),
    );
  const runStrip = () =>
    setTimer(
      newTimer(
        strips.map((s) => ({
          key: `strip${s.strip}`,
          name: `Strip ${s.strip} → ${round(s.total, 1)} s`,
          duration_sec: round(s.add, 1),
          agitation_initial_sec: 0,
          agitation_interval_sec: 0,
          agitation_duration_sec: 0,
          is_dev: false,
        })),
      ),
    );

  if (timer) {
    return (
      <div className="grid gap-4">
        <RunTimer state={timer} setState={setTimer} opts={opts} precise addSteps={[1, 2, 5]} />
        <Button variant="outline" className="h-12" onClick={() => setTimer(null)}>
          Close timer
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Section title="Enlarger timer (f-stop)">
        <div className="grid gap-3">
          <Field label="Base time (s)">
            <NumberInput value={base} onChange={setBase} min={0.1} />
          </Field>
          <div className="grid grid-cols-4 gap-2">
            {[-1, -1 / 3, -1 / 6, 1 / 6, 1 / 3, 1].map((d) => (
              <Button key={d} variant="outline" className="h-12" onClick={() => setAdjust((a) => round(a + d, 4))}>
                {d > 0 ? "+" : "−"}
                {Math.abs(d) === 1 ? "1" : Math.abs(d) > 0.3 ? "1/3" : "1/6"}
              </Button>
            ))}
            <Button variant="outline" className="col-span-2 h-12" onClick={() => setAdjust(0)}>
              Reset
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat big label="Exposure" value={`${round(exposure, 1)} s`} />
            <Stat label="Adjustment" value={`${adjust >= 0 ? "+" : ""}${round(adjust, 2)} stops`} />
          </div>
          <Button size="lg" className="h-14 text-lg" onClick={runExposure}>
            Expose {round(exposure, 1)} s
          </Button>
        </div>
      </Section>

      <Section title="Test strip">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Strips">
              <NumberInput value={count} onChange={(n) => setCount(Math.max(2, Math.min(12, Math.round(n))))} min={2} />
            </Field>
            <Field label="Step (stops)">
              <Segmented value={increment} onChange={setIncrement} options={STRIP_INCREMENTS} />
            </Field>
          </div>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-left">
              <tr>
                <th className="py-1 font-medium">Strip</th>
                <th className="py-1 font-medium">Stops</th>
                <th className="py-1 font-medium">Total</th>
                <th className="py-1 font-medium">Expose</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {strips.map((s) => (
                <tr key={s.strip} className="border-border border-t">
                  <td className="py-2">{s.strip}</td>
                  <td>+{round(s.stops, 2)}</td>
                  <td>{round(s.total, 1)} s</td>
                  <td>{round(s.add, 1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-muted-foreground text-xs">
            Expose the whole strip for strip 1's time, then cover one more section before each following exposure.
          </p>
          <Button size="lg" className="h-14 text-lg" onClick={runStrip}>
            Run test strip
          </Button>
        </div>
      </Section>
    </div>
  );
}
