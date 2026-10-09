/**
 * Client-side calculators.
 *
 * Reciprocity, depth of field and dev-time adjustment live on the backend
 * (xano/functions/calc.ts) and are called through api.ts. The `*Offline`
 * functions here mirror those formulas so the app still answers with no signal
 * in the darkroom — keep them in step with the backend. The rest (exposure,
 * dilution, printing) are simple enough to stay on the device.
 */
import type { DevTimeResult, DofResult, ReciprocityPoint, Process } from "@/lib/api";

// ───────────────────────── dev time (mirror of calc_dev_time) ─────────────────────────

export function devTimeOffline(a: {
  base_time_sec: number;
  recipe_temp_c: number;
  actual_temp_c: number;
  recipe_ei: number;
  target_ei: number;
  process: Process;
  extra_pct: number;
}): DevTimeResult {
  const warnings: string[] = [];
  const rate = a.process === "bw" ? 0.91 : 0.89;
  const dt = a.actual_temp_c - a.recipe_temp_c;
  const temp_factor = rate ** dt;
  const push_stops = a.recipe_ei > 0 && a.target_ei > 0 ? Math.log2(a.target_ei / a.recipe_ei) : 0;
  const push_factor = push_stops >= 0 ? 1.3 ** push_stops : 1.25 ** push_stops;
  const adjusted_time_sec = Math.round(a.base_time_sec * temp_factor * push_factor * (1 + a.extra_pct / 100));
  if (a.process === "bw") {
    if (a.actual_temp_c < 18) warnings.push("Below 18 °C development becomes sluggish and uneven.");
    if (a.actual_temp_c > 24) warnings.push("Above 24 °C expect grain and fog; short times risk uneven development.");
  } else if (Math.abs(dt) > 0.3) {
    warnings.push("Colour development wants the recipe temperature within ±0.3 °C; compensation is approximate.");
  }
  if (Math.abs(push_stops) > 2.1) warnings.push("More than 2 stops of push/pull: run a test roll.");
  return { adjusted_time_sec, temp_factor, push_stops, push_factor, warnings };
}

// ───────────────────────── reciprocity (mirror of calc_reciprocity) ─────────────────────────

export function reciprocityOffline(metered: number, p: number, threshold: number, table: ReciprocityPoint[]) {
  const formula_sec = metered > threshold ? threshold * (metered / threshold) ** p : metered;
  let table_sec: number | null = null;
  if (table.length >= 2) {
    let lo = table[table.length - 2]!;
    let hi = table[table.length - 1]!;
    for (let i = 1; i < table.length; i++) {
      if (metered <= table[i]!.metered) {
        lo = table[i - 1]!;
        hi = table[i]!;
        break;
      }
    }
    const k = (Math.log(metered) - Math.log(lo.metered)) / (Math.log(hi.metered) - Math.log(lo.metered));
    table_sec = Math.exp(Math.log(lo.corrected) + (Math.log(hi.corrected) - Math.log(lo.corrected)) * k);
  }
  return { formula_sec, formula_stops: Math.log2(formula_sec / metered), table_sec };
}

// ───────────────────────── depth of field (mirror of calc_dof) ─────────────────────────

export const FORMATS = ["35mm", "645", "6x6", "6x7", "4x5"] as const;
export type Format = (typeof FORMATS)[number];
export const COC: Record<Format, number> = { "35mm": 0.029, "645": 0.047, "6x6": 0.053, "6x7": 0.059, "4x5": 0.1 };

export function dofOffline(focal: number, aperture: number, distance_m: number, format: Format, coc_mm = 0): DofResult {
  const c = coc_mm > 0 ? coc_mm : COC[format];
  const s = distance_m * 1000;
  const H = (focal * focal) / (aperture * c) + focal;
  const near = (s * (H - focal)) / (H + s - 2 * focal);
  const far = s < H ? (s * (H - focal)) / (H - s) / 1000 : null;
  return {
    near_m: near / 1000,
    far_m: far,
    total_m: far === null ? null : far - near / 1000,
    far_is_infinity: far === null,
    hyperfocal_m: H / 1000,
    coc_mm: c,
  };
}

// ───────────────────────── exposure ─────────────────────────

export const APERTURES = [1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 32, 45, 64];
export const SHUTTERS = [
  1 / 8000, 1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4,
  8, 15, 30, 60,
];

/** EV at ISO 100 from aperture N and time t: EV = log2(N² / t). */
export const evFrom = (N: number, t: number) => Math.log2((N * N) / t);
/** Shutter time for an EV (ISO 100) at aperture N. */
export const shutterFor = (ev: number, N: number) => (N * N) / 2 ** ev;
/** Aperture for an EV (ISO 100) at time t. */
export const apertureFor = (ev: number, t: number) => Math.sqrt(t * 2 ** ev);
/** EV100 → EV at another ISO. */
export const evAtIso = (ev100: number, iso: number) => ev100 + Math.log2(iso / 100);

/** Sunny 16 family: base f/16 at 1/ISO, aperture widened per condition. */
export const SUNNY_CONDITIONS = [
  { key: "snow", label: "Snow / sand", aperture: 22 },
  { key: "sunny", label: "Bright sun, hard shadows", aperture: 16 },
  { key: "slight", label: "Slight overcast, soft shadows", aperture: 11 },
  { key: "overcast", label: "Overcast, barely visible shadows", aperture: 8 },
  { key: "heavy", label: "Heavy overcast", aperture: 5.6 },
  { key: "shade", label: "Open shade / sunset", aperture: 4 },
] as const;

export function nearestShutter(t: number) {
  return SHUTTERS.reduce((best, s) => (Math.abs(Math.log2(s / t)) < Math.abs(Math.log2(best / t)) ? s : best));
}

/** Bellows: effective = metered × ((extension) / focal)², extension = focal + added. */
export function bellows(focal_mm: number, extension_mm: number) {
  const factor = (extension_mm / focal_mm) ** 2;
  return { factor, stops: Math.log2(factor) };
}

export const FILTERS = [
  { name: "Yellow (Wratten 8)", factor: 2 },
  { name: "Orange (Wratten 21)", factor: 4 },
  { name: "Red (Wratten 25)", factor: 8 },
  { name: "Deep red (Wratten 29)", factor: 16 },
  { name: "Green (Wratten 11)", factor: 4 },
  { name: "Blue (80A)", factor: 4 },
  { name: "Polariser", factor: 3 },
  { name: "ND 0.3", factor: 2 },
  { name: "ND 0.6", factor: 4 },
  { name: "ND 0.9", factor: 8 },
  { name: "ND 3.0 (10 stop)", factor: 1000 },
];

// ───────────────────────── chemistry ─────────────────────────

/** "1+50" → parts; "stock" → 0 water parts. */
export function parseDilution(text: string): { a: number; b: number } | null {
  const t = text.trim().toLowerCase();
  if (t === "stock" || t === "working") return { a: 1, b: 0 };
  const m = t.match(/(\d+(?:\.\d+)?)\s*[+:]\s*(\d+(?:\.\d+)?)/);
  return m ? { a: Number(m[1]), b: Number(m[2]) } : null;
}

export function dilute(totalMl: number, a: number, b: number) {
  const concentrate = (totalMl * a) / (a + b);
  return { concentrate, water: totalMl - concentrate };
}

// ───────────────────────── printing ─────────────────────────

/** f-stop printing: base × 2^stops. */
export const fstopTime = (base: number, stops: number) => base * 2 ** stops;

/** Test strip: each strip's total time at `increment` stops apart, and the time to add for it. */
export function testStrip(base: number, increment: number, count: number) {
  const totals = Array.from({ length: count }, (_, i) => fstopTime(base, i * increment));
  return totals.map((total, i) => ({
    strip: i + 1,
    stops: i * increment,
    total,
    add: i === 0 ? total : total - totals[i - 1]!,
  }));
}
