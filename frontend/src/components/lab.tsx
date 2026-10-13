/**
 * Small shared building blocks for the lab screens. Built on the shadcn
 * primitives in components/ui and the theme tokens only, so every screen reads
 * correctly in Light, Dark and Darkroom.
 */
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Beaker, BookOpen, Calculator, NotebookPen, Pause, Settings as SettingsIcon, Timer } from "lucide-react";
import { runningTimer, remainingSec } from "@/lib/timer";
import { mmss } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// ───────────────────────── routing ─────────────────────────

export type Tab = "develop" | "timer" | "calculators" | "library" | "log" | "settings";
const TABS: Tab[] = ["develop", "timer", "calculators", "library", "log", "settings"];

function readHash(): { tab: Tab; rest: string[] } {
  const parts = window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const tab = TABS.includes(parts[0] as Tab) ? (parts[0] as Tab) : "develop";
  return { tab, rest: parts.slice(1) };
}

export function useHashRoute() {
  const [route, setRoute] = useState(readHash);
  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function go(path: string) {
  window.location.hash = `#/${path}`;
}

// ───────────────────────── chrome ─────────────────────────

const NAV: { tab: Tab; label: string; icon: typeof Beaker }[] = [
  { tab: "develop", label: "Develop", icon: Beaker },
  { tab: "timer", label: "Timer", icon: Timer },
  { tab: "calculators", label: "Calc", icon: Calculator },
  { tab: "library", label: "Library", icon: BookOpen },
  { tab: "log", label: "Log", icon: NotebookPen },
  { tab: "settings", label: "Settings", icon: SettingsIcon },
];

export function BottomNav({ current }: { current: Tab }) {
  return (
    <nav
      className="bg-background border-border fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)]"
      aria-label="Main"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-6">
        {NAV.map(({ tab, label, icon: Icon }) => {
          const active = tab === current;
          return (
            <li key={tab}>
              <a
                href={`#/${tab}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium tracking-tight",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <Icon className={cn("size-6", active && "stroke-[2.5]")} />
                <span className={cn(active && "underline underline-offset-4")}>{label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The screen's title in a bar pinned to the top, with any action and the live
 * timer chip. The subtitle sits below the bar and scrolls away with the page.
 */
export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  const scrolled = useScrolled();
  return (
    <>
      <header
        className={cn(
          "bg-background sticky top-0 z-30 -mx-4 border-b px-4 pt-[env(safe-area-inset-top)]",
          scrolled ? "border-border" : "border-transparent",
        )}
      >
        <div className="flex min-h-14 items-center justify-between gap-3">
          <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">{title}</h1>
          <div className="flex shrink-0 items-center gap-2">
            <LiveTimerChip />
            {action}
          </div>
        </div>
      </header>
      <div className="mb-4">{subtitle && <p className="text-muted-foreground text-sm">{subtitle}</p>}</div>
    </>
  );
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(() => window.scrollY > 0);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 0);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return scrolled;
}

/**
 * The step and time left of a running (or paused) timer, wherever it was
 * started: a dev run or a custom timer. Reads the persisted state, so it
 * keeps counting on every screen; tapping it opens that timer.
 */
function LiveTimerChip() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  const live = runningTimer();
  if (!live) return null;
  const { timer, path } = live;
  const step = timer.steps[timer.index];
  const rem = Math.max(0, Math.ceil(remainingSec(timer, now)));
  const paused = timer.phase === "paused";
  return (
    <a
      href={`#/${path}`}
      aria-label={`${step?.name ?? "Timer"}: ${mmss(rem)} left${paused ? ", paused" : ""}. Open timer`}
      className="border-border text-foreground flex h-9 max-w-44 items-center gap-1.5 rounded-full border px-3 text-sm font-medium"
    >
      {paused ? <Pause className="size-4 shrink-0" /> : <Timer className="size-4 shrink-0" />}
      <span className="truncate">{step?.name}</span>
      <span className="font-mono tabular-nums">{mmss(rem)}</span>
    </a>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Large segmented control: one tap target per option. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  itemClassName,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  itemClassName?: string;
}) {
  return (
    <div role="radiogroup" className={cn("border-input flex rounded-lg border p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 flex-1 rounded-md px-2 text-sm font-medium",
            o.value === value ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            itemClassName,
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  // Subgrid: fields side by side in a grid share their label and input rows, so a
  // label that wraps or a hint under one field never pushes the inputs out of line.
  // Outside a grid parent this falls back to an ordinary grid.
  return (
    <div className={cn("grid grid-rows-subgrid gap-y-1.5", hint ? "row-span-3" : "row-span-2", className)}>
      <Label className="self-end text-sm">{label}</Label>
      <div className="grid gap-1.5">{children}</div>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

/** A numeric input that keeps the user's half-typed text ("0.", "") while editing. */
export function NumberInput({
  value,
  onChange,
  step = "any",
  min,
  className,
  ...rest
}: {
  value: number;
  onChange: (n: number) => void;
  step?: string;
  min?: number;
  className?: string;
  "aria-label"?: string;
  id?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Input
      {...rest}
      inputMode="decimal"
      type="number"
      step={step}
      min={min}
      className={cn("h-12 text-lg", className)}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="border-destructive text-destructive flex items-start gap-2 rounded-md border p-3 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground border-border rounded-lg border border-dashed p-6 text-center text-sm">{children}</p>;
}

export function Stat({ label, value, big }: { label: string; value: ReactNode; big?: boolean }) {
  return (
    <div className="border-border rounded-lg border p-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className={cn("font-semibold tabular-nums", big ? "text-3xl" : "text-xl")}>{value}</div>
    </div>
  );
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** Agitation scheme: first agitation, then every N seconds for M seconds. */
export function AgitationFields({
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
