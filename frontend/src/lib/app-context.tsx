import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { PublicUser } from "@xano-sdk/auth";
import {
  clearCache,
  getSettingsApi,
  getToken,
  me,
  onUnauthorized,
  saveSettingsApi,
  setToken,
  type Settings,
  type SettingsInput,
} from "@/lib/api";
import { applyTheme, getDim, getMode, setTheme, type Dim, type Mode } from "@/lib/theme";

export type Prefs = {
  theme: Mode;
  darkroom_brightness: Dim;
  temp_unit: "c" | "f";
  sound: boolean;
  vibration: boolean;
  keep_awake: boolean;
  default_tank_ml: number;
};

const PREFS_KEY = "lab.prefs";

function localPrefs(): Prefs {
  const base: Prefs = {
    theme: getMode(),
    darkroom_brightness: getDim(),
    temp_unit: "c",
    sound: true,
    vibration: true,
    keep_awake: true,
    default_tank_ml: 500,
  };
  try {
    return { ...base, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>), theme: base.theme, darkroom_brightness: base.darkroom_brightness };
  } catch {
    return base;
  }
}

type Ctx = {
  user: PublicUser | null;
  ready: boolean;
  prefs: Prefs;
  updatePrefs: (patch: Partial<Prefs>) => void;
  signedIn: (token: string) => Promise<void>;
  signOut: () => void;
};

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [ready, setReady] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(localPrefs);

  const adoptSettings = useCallback((s: Settings) => {
    const next: Prefs = {
      theme: s.theme || "dark",
      darkroom_brightness: s.darkroom_brightness || "medium",
      temp_unit: s.temp_unit || "c",
      sound: s.sound,
      vibration: s.vibration,
      keep_awake: s.keep_awake,
      default_tank_ml: s.default_tank_ml,
    };
    setPrefs(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    setTheme(next.theme, next.darkroom_brightness);
  }, []);

  const load = useCallback(async () => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    try {
      const [u, s] = await Promise.all([me(), getSettingsApi()]);
      setUser(u);
      adoptSettings(s);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setReady(true);
    }
  }, [adoptSettings]);

  useEffect(() => {
    void load();
    const out = () => {
      setToken(null);
      setUser(null);
    };
    onUnauthorized.addEventListener("unauthorized", out);
    return () => onUnauthorized.removeEventListener("unauthorized", out);
  }, [load]);

  const updatePrefs = useCallback(
    (patch: Partial<Prefs>) => {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      if (patch.theme || patch.darkroom_brightness) setTheme(next.theme, next.darkroom_brightness);
      if (user) {
        const body: SettingsInput = { ...next };
        // Best effort: the local copy already applies; the server copy follows the user.
        void saveSettingsApi(body).catch(() => undefined);
      }
    },
    [prefs, user],
  );

  const signedIn = useCallback(
    async (token: string) => {
      setToken(token);
      setReady(false);
      await load();
    },
    [load],
  );

  const signOut = useCallback(() => {
    setToken(null);
    clearCache();
    localStorage.removeItem("lab.activeRun");
    setUser(null);
    applyTheme(getMode(), getDim());
  }, []);

  return (
    <AppContext.Provider value={{ user, ready, prefs, updatePrefs, signedIn, signOut }}>{children}</AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside AppProvider");
  return ctx;
}

/** Tiny async-data hook: load, reload, error and a loading flag. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    loader()
      .then((d) => {
        if (alive) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
