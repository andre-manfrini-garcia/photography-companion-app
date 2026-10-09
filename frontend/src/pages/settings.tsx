import { LogOut, Moon, Sun, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Field, NumberInput, PageHeader, Section, Segmented } from "@/components/lab";
import { useApp, type Prefs } from "@/lib/app-context";
import { wakeLockSupported } from "@/lib/cues";

export default function SettingsPage() {
  const { user, prefs, updatePrefs, signOut } = useApp();

  return (
    <>
      <PageHeader title="Settings" subtitle={user?.email ?? undefined} />

      <Section title="Theme">
        <Segmented<Prefs["theme"]>
          value={prefs.theme}
          onChange={(theme) => updatePrefs({ theme })}
          options={[
            { value: "light", label: <span className="flex items-center justify-center gap-1.5"><Sun className="size-4" />Light</span> },
            { value: "dark", label: <span className="flex items-center justify-center gap-1.5"><Moon className="size-4" />Dark</span> },
            { value: "darkroom", label: <span className="flex items-center justify-center gap-1.5"><Lightbulb className="size-4" />Darkroom</span> },
          ]}
        />
        <p className="text-muted-foreground mt-2 text-sm">
          Darkroom mode draws only red on black: no white, blue or green, no images and no animation. Still keep the
          phone face-down near paper and test with a coin test for your safelight setup.
        </p>
        {prefs.theme === "darkroom" && (
          <Field label="Darkroom brightness" className="mt-4">
            <Segmented<Prefs["darkroom_brightness"]>
              value={prefs.darkroom_brightness}
              onChange={(darkroom_brightness) => updatePrefs({ darkroom_brightness })}
              options={[
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ]}
            />
          </Field>
        )}
      </Section>

      <Section title="Timer">
        <div className="grid gap-1">
          <Toggle label="Sound cues" checked={prefs.sound} onChange={(sound) => updatePrefs({ sound })} />
          <Toggle label="Vibration cues" checked={prefs.vibration} onChange={(vibration) => updatePrefs({ vibration })} />
          <Toggle
            label="Keep screen awake while timing"
            hint={wakeLockSupported() ? undefined : "This browser doesn't support the Wake Lock API."}
            checked={prefs.keep_awake}
            onChange={(keep_awake) => updatePrefs({ keep_awake })}
          />
        </div>
      </Section>

      <Section title="Units">
        <div className="grid gap-4">
          <Field label="Temperature">
            <Segmented<Prefs["temp_unit"]>
              value={prefs.temp_unit}
              onChange={(temp_unit) => updatePrefs({ temp_unit })}
              options={[
                { value: "c", label: "°C" },
                { value: "f", label: "°F" },
              ]}
            />
          </Field>
          <Field label="Default tank volume (ml)">
            <NumberInput value={prefs.default_tank_ml} min={50} onChange={(default_tank_ml) => updatePrefs({ default_tank_ml })} />
          </Field>
        </div>
      </Section>

      <Button variant="outline" size="lg" className="h-12 w-full" onClick={signOut}>
        <LogOut /> Sign out
      </Button>
    </>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <div>
        <Label htmlFor={id} className="text-base">
          {label}
        </Label>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="scale-125" />
    </div>
  );
}
