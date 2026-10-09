/**
 * Light / Dark / Darkroom safe mode.
 *
 * The choice is mirrored to localStorage so the inline script in index.html can
 * apply it before first paint (no white flash in a darkroom), and saved to the
 * user's settings row on the backend so it follows them across devices.
 */
export type Mode = "light" | "dark" | "darkroom";
export type Dim = "low" | "medium" | "high";

const MODE_KEY = "lab.theme";
const DIM_KEY = "lab.dim";
const listeners = new Set<() => void>();

export function getMode(): Mode {
  const stored = localStorage.getItem(MODE_KEY);
  if (stored === "light" || stored === "dark" || stored === "darkroom") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getDim(): Dim {
  const stored = localStorage.getItem(DIM_KEY);
  return stored === "low" || stored === "high" ? stored : "medium";
}

export function applyTheme(mode: Mode, dim: Dim) {
  const root = document.documentElement;
  root.classList.toggle("dark", mode !== "light");
  root.classList.toggle("darkroom", mode === "darkroom");
  root.dataset.dim = dim;
  root.style.background = mode === "darkroom" ? "#000" : "";
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", mode === "light" ? "#ffffff" : "#000000");
}

export function setTheme(mode: Mode, dim: Dim = getDim()) {
  localStorage.setItem(MODE_KEY, mode);
  localStorage.setItem(DIM_KEY, dim);
  applyTheme(mode, dim);
  listeners.forEach((l) => l());
}

/** Subscribe to theme changes; returns the unsubscribe. */
export function watchMode(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isDarkroom() {
  return document.documentElement.classList.contains("darkroom");
}
