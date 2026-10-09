/** 0:00 / 12:05 / -0:03 */
export function mmss(totalSec: number): string {
  const neg = totalSec < 0;
  const s = Math.abs(Math.round(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${neg ? "-" : ""}${m}:${r.toString().padStart(2, "0")}`;
}

/** Parses "7:30", "7m30", "450" (seconds) or "7.5m". Returns null when unreadable. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const colon = t.match(/^(\d+):(\d{1,2})$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const ms = t.match(/^(\d+(?:\.\d+)?)m(?:in)?\s*(\d+)?s?$/);
  if (ms) return Math.round(Number(ms[1]) * 60 + Number(ms[2] ?? 0));
  const sec = t.match(/^(\d+(?:\.\d+)?)s?$/);
  if (sec) return Math.round(Number(sec[1]));
  return null;
}

/** Human exposure time: 1/125, 0.5 s, 12 s, 3 min 20 s, 1 h 5 min. */
export function exposureTime(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  if (sec < 1) return `1/${Math.round(1 / sec)}`;
  if (sec < 60) return `${round(sec, sec < 10 ? 1 : 0)} s`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return s ? `${m} min ${s} s` : `${m} min`;
  }
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function metres(m: number | null): string {
  if (m === null) return "∞";
  if (m < 1) return `${Math.round(m * 100)} cm`;
  return `${round(m, m < 10 ? 2 : 1)} m`;
}

export function cToF(c: number) {
  return round((c * 9) / 5 + 32, 1);
}
export function fToC(f: number) {
  return round(((f - 32) * 5) / 9, 1);
}
export function temp(c: number, unit: "c" | "f") {
  return unit === "f" ? `${cToF(c)} °F` : `${round(c, 1)} °C`;
}

export function processLabel(p: string) {
  return p === "c41" ? "C-41" : p === "e6" ? "E-6" : "B&W";
}

export function dateShort(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** "1/3 stop" style for push/pull. */
export function stops(n: number): string {
  if (Math.abs(n) < 0.05) return "box speed";
  const sign = n > 0 ? "+" : "−";
  return `${sign}${round(Math.abs(n), 1)} stop${Math.abs(n) >= 1.05 ? "s" : ""}`;
}
