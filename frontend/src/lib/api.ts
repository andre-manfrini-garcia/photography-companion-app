// The one contract: endpoint paths and request types come from the generated
// route manifest, and response *types* from your xanosdk query defs. Never
// hand-type a URL or a request body: change a def and everything here follows.
//
// Keep the backend out of the browser bundle:
//   • Paths and verbs: `routePath()` / `ROUTES` from xano/routes.gen.ts, plain data
//     generated from the defs (`npm run xano:routes`; dev, build and typecheck
//     regenerate it). Never import a def as a VALUE for its getPath()/verb.
//   • Request types: `RouteInputs["<VERB> <name>"]` from the same file.
//   • Response types: `import type` the def. InferResponse erases to nothing.

import type { InferResponse } from "@xano/sdk";
import type { AuthTokenResponse, PublicUser } from "@xano-sdk/auth";
import type { listFilms, listDevelopers, listRecipes, listTemplates } from "../../../xano/api/library.js";
import type { listSessions, filmStats, createSession } from "../../../xano/api/sessions.js";
import type { listBatches, createBatch } from "../../../xano/api/chemistry.js";
import type { saveSettings, reciprocityQuery, dofQuery, devTimeQuery } from "../../../xano/api/settings-calc.js";
import type { listSequences } from "../../../xano/api/timers.js";
import { ROUTES, routePath, type RouteInputs, type RouteName } from "../../../xano/routes.gen.js";

// Types the global the deploy injects, for every file in the project: the
// documented `window.XANO_HOST` reads compile anywhere. `undefined` in dev.
declare global {
  interface Window {
    XANO_HOST?: string;
  }
}

/**
 * The deployed Xano backend's base URL. Injected as `window.XANO_HOST` by
 * `npx xanosdk deploy <entry> --static <dir>`, or read from `VITE_XANO_HOST` in dev.
 * Empty string when neither is set (the UI runs with no backend).
 */
export const XANO_HOST: string =
  (typeof window !== "undefined" && window.XANO_HOST) ||
  import.meta.env.VITE_XANO_HOST ||
  "";

// ───────────────────────── types ─────────────────────────

type Override<T, U> = Omit<T, keyof U> & U;

export type Process = "bw" | "c41" | "e6";
export type ReciprocityPoint = { metered: number; corrected: number };
export type Film = Override<InferResponse<typeof listFilms>[number], { reciprocity_table: ReciprocityPoint[] }>;
export type Developer = InferResponse<typeof listDevelopers>[number];
export type Recipe = Override<
  InferResponse<typeof listRecipes>[number],
  { film_name: string; film_manufacturer: string; film_iso: number; developer_name: string }
>;
export type TemplateStep = {
  key: string;
  name: string;
  duration_sec: number;
  /** -1 = agitate continuously for the whole step. */
  agitation_initial_sec: number;
  agitation_interval_sec: number;
  agitation_duration_sec: number;
  /** The developer step: its time comes from the recipe. */
  is_dev: boolean;
};
export type ProcessTemplate = Override<InferResponse<typeof listTemplates>[number], { steps: TemplateStep[] }>;
export type StepLog = { key: string; name: string; planned_sec: number; actual_sec: number };
type SessionPage = InferResponse<typeof listSessions>;
export type DevSession = Override<
  SessionPage["items"][number],
  { film_name: string; film_manufacturer: string; developer_name: string | null; steps_log: StepLog[] | Record<string, never> }
>;
export type SessionList = Override<SessionPage, { items: DevSession[] }>;
export type FilmStats = InferResponse<typeof filmStats>;
export type Batch = Override<
  InferResponse<typeof listBatches>[number],
  {
    age_days: number;
    days_left: number | null;
    capacity_pct: number | null;
    time_comp_pct: number;
    status: "ok" | "warning" | "exhausted";
  }
>;
export type BatchRow = InferResponse<typeof createBatch>;
export type Settings = InferResponse<typeof saveSettings>;
export type ReciprocityResult = Override<
  InferResponse<typeof reciprocityQuery>,
  {
    formula_sec: number;
    formula_stops: number;
    p: number;
    threshold_sec: number;
    film_name: string | null;
    notes: string | null;
  }
>;
export type DofResult = {
  [K in keyof InferResponse<typeof dofQuery>]: K extends "far_m" | "total_m"
    ? number | null
    : K extends "far_is_infinity"
      ? boolean
      : number;
};
export type DevTimeResult = Override<
  InferResponse<typeof devTimeQuery>,
  { adjusted_time_sec: number; temp_factor: number; push_stops: number; push_factor: number; warnings: string[] }
>;
export type CreatedSession = InferResponse<typeof createSession>;
export type TimerSequence = Override<InferResponse<typeof listSequences>[number], { steps: TemplateStep[] }>;

export type FilmInput = RouteInputs["POST films"];
export type DeveloperInput = RouteInputs["POST developers"];
export type RecipeInput = RouteInputs["POST recipes"];
export type TemplateInput = Override<RouteInputs["POST process_templates"], { steps: TemplateStep[] }>;
export type SessionInput = RouteInputs["POST dev_sessions"];
export type BatchInput = RouteInputs["POST chemistry_batches"];
export type SettingsInput = RouteInputs["PUT settings"];
export type SequenceInput = Override<RouteInputs["POST timer_sequences"], { steps: TemplateStep[] }>;

// ───────────────────────── transport ─────────────────────────

const TOKEN_KEY = "lab.token";
const CACHE_PREFIX = "lab.cache:";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Fired when the backend refuses the token, so the app can return to sign-in. */
export const onUnauthorized = new EventTarget();

async function call<T>(
  name: RouteName,
  input?: Record<string, unknown>,
  params?: Record<string, string | number>,
): Promise<T> {
  const verb = ROUTES[name].verb;
  let url = XANO_HOST + routePath(name, params);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  let body: string | undefined;
  if (verb === "GET" || verb === "DELETE") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(input ?? {})) {
      if (v === undefined || v === null || v === "") continue;
      qs.set(k, String(v));
    }
    if ([...qs].length) url += `?${qs}`;
  } else {
    headers["content-type"] = "application/json";
    body = JSON.stringify(input ?? {});
  }
  const res = await fetch(url, { method: verb, headers, body });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { message?: string };
      if (err.message) message = err.message;
    } catch {
      // not JSON
    }
    if (res.status === 401) onUnauthorized.dispatchEvent(new Event("unauthorized"));
    throw new ApiError(message, res.status);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * A GET whose last good answer is kept in localStorage, so the library and
 * templates are there when the darkroom has no signal.
 */
async function cachedGet<T>(name: RouteName, input?: Record<string, unknown>): Promise<T> {
  const key = CACHE_PREFIX + name + JSON.stringify(input ?? {});
  try {
    const fresh = await call<T>(name, input);
    localStorage.setItem(key, JSON.stringify(fresh));
    return fresh;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const stale = localStorage.getItem(key);
    if (stale) return JSON.parse(stale) as T;
    throw new Error("Offline, and this hasn't been loaded before.");
  }
}

export function clearCache() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
}

// ───────────────────────── auth ─────────────────────────

export const signup = (body: RouteInputs["POST auth/signup"]) => call<AuthTokenResponse>("POST auth/signup", body);
export const login = (body: RouteInputs["POST auth/login"]) => call<AuthTokenResponse>("POST auth/login", body);
export const me = () => cachedGet<PublicUser>("GET auth/me");

// ───────────────────────── library ─────────────────────────

export const listFilmsApi = (q?: RouteInputs["GET films"]) => cachedGet<Film[]>("GET films", q);
export const createFilmApi = (body: FilmInput) => call<Film>("POST films", body);
export const updateFilmApi = (film_id: number, body: FilmInput) =>
  call<Film>("PUT films/{film_id}", body, { film_id });
export const deleteFilmApi = (film_id: number) => call<unknown>("DELETE films/{film_id}", undefined, { film_id });

export const listDevelopersApi = (q?: RouteInputs["GET developers"]) => cachedGet<Developer[]>("GET developers", q);
export const createDeveloperApi = (body: DeveloperInput) => call<Developer>("POST developers", body);
export const updateDeveloperApi = (developer_id: number, body: DeveloperInput) =>
  call<Developer>("PUT developers/{developer_id}", body, { developer_id });
export const deleteDeveloperApi = (developer_id: number) =>
  call<unknown>("DELETE developers/{developer_id}", undefined, { developer_id });

export const listRecipesApi = (q?: RouteInputs["GET recipes"]) => cachedGet<Recipe[]>("GET recipes", q);
export const createRecipeApi = (body: RecipeInput) => call<Recipe>("POST recipes", body);
export const updateRecipeApi = (recipe_id: number, body: RecipeInput) =>
  call<Recipe>("PUT recipes/{recipe_id}", body, { recipe_id });
export const deleteRecipeApi = (recipe_id: number) =>
  call<unknown>("DELETE recipes/{recipe_id}", undefined, { recipe_id });

export const listTemplatesApi = () => cachedGet<ProcessTemplate[]>("GET process_templates");
export const createTemplateApi = (body: TemplateInput) => call<ProcessTemplate>("POST process_templates", body);
export const updateTemplateApi = (template_id: number, body: TemplateInput) =>
  call<ProcessTemplate>("PUT process_templates/{template_id}", body, { template_id });
export const deleteTemplateApi = (template_id: number) =>
  call<unknown>("DELETE process_templates/{template_id}", undefined, { template_id });

// ───────────────────────── log ─────────────────────────

export const listSessionsApi = (q?: RouteInputs["GET dev_sessions"]) => cachedGet<SessionList>("GET dev_sessions", q);
export const createSessionApi = (body: SessionInput) => call<CreatedSession>("POST dev_sessions", body);
export const updateSessionApi = (session_id: number, body: SessionInput) =>
  call<CreatedSession>("PUT dev_sessions/{session_id}", body, { session_id });
export const deleteSessionApi = (session_id: number) =>
  call<unknown>("DELETE dev_sessions/{session_id}", undefined, { session_id });
export const filmStatsApi = () => cachedGet<FilmStats>("GET stats/films");

// ───────────────────────── chemistry ─────────────────────────

export const listBatchesApi = (q?: RouteInputs["GET chemistry_batches"]) =>
  cachedGet<Batch[]>("GET chemistry_batches", q);
export const createBatchApi = (body: BatchInput) => call<BatchRow>("POST chemistry_batches", body);
export const updateBatchApi = (batch_id: number, body: BatchInput) =>
  call<BatchRow>("PUT chemistry_batches/{batch_id}", body, { batch_id });
export const useBatchApi = (batch_id: number, rolls = 1) =>
  call<BatchRow>("POST chemistry_batches/{batch_id}/use", { rolls }, { batch_id });
export const deleteBatchApi = (batch_id: number) =>
  call<unknown>("DELETE chemistry_batches/{batch_id}", undefined, { batch_id });

// ───────────────────────── settings ─────────────────────────

export const getSettingsApi = () => cachedGet<Settings>("GET settings");
export const saveSettingsApi = (body: SettingsInput) => call<Settings>("PUT settings", body);

// ───────────────────────── custom timers ─────────────────────────

export const listSequencesApi = () => cachedGet<TimerSequence[]>("GET timer_sequences");
export const createSequenceApi = (body: SequenceInput) => call<TimerSequence>("POST timer_sequences", body);
export const updateSequenceApi = (sequence_id: number, body: SequenceInput) =>
  call<TimerSequence>("PUT timer_sequences/{sequence_id}", body, { sequence_id });
export const deleteSequenceApi = (sequence_id: number) =>
  call<unknown>("DELETE timer_sequences/{sequence_id}", undefined, { sequence_id });

// ───────────────────────── calculators ─────────────────────────

export const reciprocityApi = (body: RouteInputs["POST calc/reciprocity"]) =>
  call<ReciprocityResult>("POST calc/reciprocity", body);
export const dofApi = (body: RouteInputs["POST calc/dof"]) => call<DofResult>("POST calc/dof", body);
export const devTimeApi = (body: RouteInputs["POST calc/dev_time"]) => call<DevTimeResult>("POST calc/dev_time", body);

/** True when the request never reached the server (as opposed to the server refusing it). */
export function isOffline(err: unknown) {
  return !(err instanceof ApiError);
}
