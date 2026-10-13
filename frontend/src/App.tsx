import { useState } from "react";
import { Aperture, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BottomNav, ErrorNote, Field, Segmented, errMsg, useHashRoute } from "@/components/lab";
import { useApp } from "@/lib/app-context";
import { login, signup, XANO_HOST } from "@/lib/api";
import DevelopPage from "@/pages/develop";
import CalculatorsPage from "@/pages/calculators";
import TimerPage from "@/pages/timer";
import LibraryPage from "@/pages/library";
import LogPage from "@/pages/log";
import SettingsPage from "@/pages/settings";

export default function App() {
  const { user, ready } = useApp();
  const route = useHashRoute();

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Loader2 className="text-muted-foreground size-8 animate-spin" aria-label="Loading" />
      </main>
    );
  }
  if (!user) return <AuthScreen />;

  return (
    <>
      <main className="mx-auto max-w-2xl px-4 pb-28">
        {route.tab === "develop" && <DevelopPage rest={route.rest} />}
        {route.tab === "timer" && <TimerPage />}
        {route.tab === "calculators" && <CalculatorsPage rest={route.rest} />}
        {route.tab === "library" && <LibraryPage rest={route.rest} />}
        {route.tab === "log" && <LogPage />}
        {route.tab === "settings" && <SettingsPage />}
      </main>
      <BottomNav current={route.tab} />
    </>
  );
}

function AuthScreen() {
  const { signedIn } = useApp();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = mode === "login" ? await login({ email, password }) : await signup({ name, email, password });
      await signedIn(res.authToken);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Card>
        <CardHeader>
          <div className="mb-2 flex items-center gap-2">
            <Aperture className="size-7" />
            <CardTitle className="text-2xl tracking-tight">Dev Lab</CardTitle>
          </div>
          <CardDescription>Plan, time and log every roll you develop at home.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "login", label: "Sign in" },
                { value: "signup", label: "Create account" },
              ]}
            />
            {mode === "signup" && (
              <Field label="Name">
                <Input className="h-12" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </Field>
            )}
            <Field label="Email">
              <Input
                className="h-12"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </Field>
            <Field label="Password" hint={mode === "signup" ? "At least 8 characters, with a letter and a digit." : undefined}>
              <Input
                className="h-12"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
            </Field>
            <ErrorNote>{error}</ErrorNote>
            {!XANO_HOST && <ErrorNote>No backend configured: run `npm run xano:deploy`, then restart the dev server.</ErrorNote>}
            <Button type="submit" size="lg" className="h-12 text-base" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "login" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
