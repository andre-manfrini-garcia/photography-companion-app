/**
 * Small shared building blocks for the lab screens. Built on the shadcn
 * primitives in components/ui and the theme tokens only, so every screen reads
 * correctly in Light, Dark and Darkroom.
 */
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Beaker, BookOpen, Calculator, NotebookPen, Settings as SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// ───────────────────────── routing ─────────────────────────

export type Tab = "develop" | "calculators" | "library" | "log" | "settings";
const TABS: Tab[] = ["develop", "calculators", "library", "log", "settings"];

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
  { tab: "calculators", label: "Calculators", icon: Calculator },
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
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {NAV.map(({ tab, label, icon: Icon }) => {
          const active = tab === current;
          return (
            <li key={tab}>
              <a
                href={`#/${tab}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium",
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

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted-foreground mt-1 text-sm">{subtitle}</p>}
      </div>
      {action}
    </header>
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
