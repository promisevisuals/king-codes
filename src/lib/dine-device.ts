/**
 * Settings that belong to one staff device (this phone, this tablet), saved in the browser:
 * the alert sound, its volume and the look of the Live screen. Each waiter can choose their own.
 */
export type BoardTheme = "light" | "dark" | "bright";
export type SoundId = "chime" | "bell" | "dingdong" | "marimba" | "alarm";
export type DevicePrefs = { sound: SoundId; volume: number; muted: boolean; theme: BoardTheme; lateRepeat: boolean };

const KEY = "kc-dine-prefs";
const DEFAULTS: DevicePrefs = { sound: "chime", volume: 0.7, muted: false, theme: "light", lateRepeat: true };

/** `scope` keeps a kitchen/bar screen's choices separate from the Live screen on the same device. */
export function loadPrefs(scope = "", base: Partial<DevicePrefs> = {}): DevicePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + scope) || "{}") as Partial<DevicePrefs>;
    if (scope) return { ...DEFAULTS, ...base, ...raw };
    if (localStorage.getItem("kc-dine-sound") === "off" && raw.muted === undefined) raw.muted = true;
    return { ...DEFAULTS, ...raw };
  } catch {
    return DEFAULTS;
  }
}
export function savePrefs(p: DevicePrefs, scope = "") {
  try {
    localStorage.setItem(KEY + scope, JSON.stringify(p));
  } catch {
    /* private mode: keep for this visit only */
  }
}

export const SOUNDS: { id: SoundId; label: string }[] = [
  { id: "chime", label: "Chime" },
  { id: "bell", label: "Counter bell" },
  { id: "dingdong", label: "Ding-dong" },
  { id: "marimba", label: "Marimba" },
  { id: "alarm", label: "Loud alarm (noisy places)" },
];

// note lists: [frequency Hz, start s, length s, wave]
type Note = [number, number, number, OscillatorType];
const PATTERNS: Record<SoundId, Note[]> = {
  chime: [[880, 0, 0.16, "sine"], [880, 0.18, 0.16, "sine"]],
  bell: [[1568, 0, 0.9, "triangle"], [2093, 0, 0.6, "sine"]],
  dingdong: [[784, 0, 0.45, "sine"], [622, 0.4, 0.7, "sine"]],
  marimba: [[523, 0, 0.2, "sine"], [659, 0.12, 0.2, "sine"], [784, 0.24, 0.35, "sine"]],
  alarm: [[1000, 0, 0.12, "square"], [1300, 0.14, 0.12, "square"], [1000, 0.28, 0.12, "square"], [1300, 0.42, 0.12, "square"]],
};
/** The "late" reminder is lower and longer, so staff can tell it apart from a new order. */
const LATE: Note[] = [[440, 0, 0.35, "triangle"], [330, 0.38, 0.5, "triangle"]];

let ctx: AudioContext | null = null;
export function playSound(p: Pick<DevicePrefs, "sound" | "volume" | "muted">, kind: "new" | "late" = "new") {
  if (p.muted) return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = ctx || new Ctx();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const peak = Math.max(0.02, Math.min(1, p.volume)) * (p.sound === "alarm" ? 0.25 : 0.45);
    for (const [f, t, len, wave] of kind === "late" ? LATE : PATTERNS[p.sound]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + t);
      g.gain.exponentialRampToValueAtTime(peak, now + t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t + len);
      o.connect(g).connect(ctx.destination);
      o.start(now + t);
      o.stop(now + t + len + 0.02);
    }
  } catch {
    /* no audio on this device */
  }
}
