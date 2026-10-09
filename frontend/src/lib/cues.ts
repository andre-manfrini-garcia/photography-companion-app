/**
 * Audible + vibration cues and the screen wake lock for running timers.
 * Audio needs a user gesture to start: call `unlockAudio()` from a tap.
 */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) ctx = new AC();
  }
  void ctx?.resume();
}

function tone(freq: number, startAt: number, dur: number, gain = 0.25) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, startAt);
  g.gain.linearRampToValueAtTime(gain, startAt + 0.01);
  g.gain.setValueAtTime(gain, startAt + dur - 0.02);
  g.gain.linearRampToValueAtTime(0, startAt + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + dur + 0.02);
}

export type Cue = "agitate" | "agitate_end" | "countdown" | "step_done" | "all_done";

const PATTERNS: Record<Cue, { tones: [number, number, number][]; vibrate: number[] }> = {
  agitate: { tones: [[880, 0, 0.12], [880, 0.18, 0.12]], vibrate: [120, 80, 120] },
  agitate_end: { tones: [[520, 0, 0.1]], vibrate: [60] },
  countdown: { tones: [[660, 0, 0.08]], vibrate: [40] },
  step_done: { tones: [[988, 0, 0.25], [740, 0.3, 0.25], [988, 0.6, 0.45]], vibrate: [400, 150, 400, 150, 600] },
  all_done: { tones: [[784, 0, 0.2], [988, 0.25, 0.2], [1175, 0.5, 0.6]], vibrate: [300, 100, 300, 100, 800] },
};

export function cue(kind: Cue, opts: { sound: boolean; vibration: boolean }) {
  const p = PATTERNS[kind];
  if (opts.sound && ctx) {
    const now = ctx.currentTime + 0.02;
    for (const [f, at, d] of p.tones) tone(f, now + at, d);
  }
  if (opts.vibration && "vibrate" in navigator) navigator.vibrate(p.vibrate);
}

// ───────────────────────── wake lock ─────────────────────────

let sentinel: WakeLockSentinel | null = null;
let wanted = false;

async function acquire() {
  if (!wanted || sentinel || document.visibilityState !== "visible") return;
  try {
    sentinel = await navigator.wakeLock.request("screen");
    sentinel.addEventListener("release", () => {
      sentinel = null;
    });
  } catch {
    sentinel = null; // unsupported, or the battery saver refused it
  }
}

document.addEventListener("visibilitychange", () => void acquire());

export function keepAwake(on: boolean) {
  wanted = on && "wakeLock" in navigator;
  if (wanted) void acquire();
  else if (sentinel) {
    void sentinel.release();
    sentinel = null;
  }
}

export const wakeLockSupported = () => "wakeLock" in navigator;
