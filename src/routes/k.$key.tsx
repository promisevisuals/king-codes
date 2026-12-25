/**
 * King Codes Dine kitchen and bar screen. Opens from a secret link on a tablet, phone or TV browser:
 *   /k/<station key>?s=kitchen | bar | all
 * No sign-in. Shows tickets for this station only, oldest first, with a timer on each.
 * Staff tap items as they make them, then Ready. Waiters see "ready" on the Live screen.
 * The link can't see money, bank details or the menu settings, and "New links" in the dashboard cancels it.
 */
import { createFileRoute } from "@tanstack/react-router";
import { BellOff, BellRing, Check, ChefHat, Maximize2, Monitor, Moon, RotateCcw, Sun, Wine } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Station, type StationTicket, type StationView, stationMark, stationView } from "@/lib/api/dine";
import { type BoardTheme, type DevicePrefs, loadPrefs, playSound, savePrefs, SOUNDS, type SoundId } from "@/lib/dine-device";

type Screen = Station | "all";
export const Route = createFileRoute("/k/$key")({
  validateSearch: (s: Record<string, unknown>): { s: Screen } => ({ s: s.s === "bar" || s.s === "all" ? s.s : "kitchen" }),
  component: StationPage,
});

const NAMES: Record<Screen, string> = { kitchen: "Kitchen", bar: "Bar", all: "All orders" };
const minsSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Which stations a ticket on this screen is responsible for marking ready. */
const stationsFor = (t: StationTicket, screen: Screen): Station[] => (screen === "all" ? ([...new Set(t.lines.map((l) => l.station))] as Station[]) : [screen]);
const isReady = (t: StationTicket, screen: Screen) => stationsFor(t, screen).every((st) => t.station_done?.[st]);

function StationPage() {
  const { key } = Route.useParams();
  const { s: screen } = Route.useSearch();
  const scope = `-station-${screen}`;
  const [prefs, setPrefsState] = useState<DevicePrefs>(() => loadPrefs(scope, { theme: "dark", sound: screen === "kitchen" ? "bell" : "chime" }));
  const prefsRef = useRef(prefs);
  const setPrefs = (p: DevicePrefs) => {
    prefsRef.current = p;
    setPrefsState(p);
    savePrefs(p, scope);
  };
  const [started, setStarted] = useState(false);
  const [data, setData] = useState<StationView | null>(null);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [lastOk, setLastOk] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [showSettings, setShowSettings] = useState(false);
  const [fresh, setFresh] = useState<Record<string, number>>({});
  const seen = useRef<Set<string> | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`kc-kds-ticked-${key}`) || "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  });

  const load = useCallback(async () => {
    try {
      const d = await stationView(key, screen);
      const ids = d.orders.map((o) => o.id);
      if (seen.current) {
        const added = ids.filter((id) => !seen.current!.has(id));
        if (added.length) {
          playSound(prefsRef.current);
          const at = Date.now();
          setFresh((f) => ({ ...f, ...Object.fromEntries(added.map((id) => [id, at])) }));
        }
      }
      seen.current = new Set(ids);
      setData(d);
      setError("");
      setOffline(false);
      setLastOk(Date.now());
      document.title = `${NAMES[screen]} · ${d.venue.name}`;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/not valid/i.test(msg)) setError(msg);
      else setOffline(true);
    }
  }, [key, screen]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 4000);
    const c = window.setInterval(() => setNow(Date.now()), 10000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(c);
    };
  }, [load]);

  // Keep the tablet's screen awake while this page is open.
  useEffect(() => {
    if (!started) return;
    let lock: { release: () => Promise<void> } | null = null;
    const ask = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === "visible") lock = await wl.request("screen");
      } catch {
        /* not supported: the screen may dim on its own */
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => undefined);
    };
  }, [started]);

  useEffect(() => {
    try {
      sessionStorage.setItem(`kc-kds-ticked-${key}`, JSON.stringify(ticked));
    } catch {
      /* private mode */
    }
  }, [ticked, key]);

  const target = data?.venue.serve_min ?? 20;
  const { making, ready } = useMemo(() => {
    const all = data?.orders ?? [];
    return { making: all.filter((t) => !isReady(t, screen)), ready: all.filter((t) => isReady(t, screen)) };
  }, [data, screen]);

  // A lower reminder once a minute while any ticket is past the venue's target time.
  const lastLate = useRef(0);
  useEffect(() => {
    if (!prefs.lateRepeat || !started) return;
    if (making.some((t) => minsSince(t.created_at, now) >= target) && now - lastLate.current >= 60000) {
      lastLate.current = now;
      playSound(prefs, "late");
    }
  }, [making, now, target, prefs, started]);

  const mark = async (t: StationTicket, action: "start" | "ready" | "undo") => {
    setBusy((b) => ({ ...b, [t.id]: true }));
    try {
      for (const st of stationsFor(t, screen)) {
        await stationMark(key, t.id, st, action);
        if (action === "start") break;
      }
      await load();
    } catch {
      setOffline(true);
    } finally {
      setBusy((b) => ({ ...b, [t.id]: false }));
    }
  };

  const Icon = screen === "bar" ? Wine : screen === "all" ? Monitor : ChefHat;

  if (error) {
    return (
      <main className="kk-page kk-center" data-kk-theme={prefs.theme}>
        <div className="kk-gate">
          <Icon aria-hidden className="kk-gate-icon" />
          <h1>This screen link doesn't work any more</h1>
          <p>{error} The manager can find the current link in King Codes under Table ordering, Tables &amp; screens.</p>
        </div>
      </main>
    );
  }

  if (!started) {
    return (
      <main className="kk-page kk-center" data-kk-theme={prefs.theme}>
        <div className="kk-gate">
          <Icon aria-hidden className="kk-gate-icon" />
          <p className="kk-gate-venue">{data?.venue.name ?? "Loading…"}</p>
          <h1>{NAMES[screen]} screen</h1>
          <p>New orders will appear here with a sound. Leave this screen open and plugged in.</p>
          <button
            type="button"
            className="kk-start"
            onClick={() => {
              playSound({ ...prefs, muted: false }); // browsers only allow sound after a tap
              setStarted(true);
            }}
          >
            Start the {NAMES[screen].toLowerCase()} screen
          </button>
          <button type="button" className="kk-link" onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}>
            <Maximize2 aria-hidden /> Full screen
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="kk-page" data-kk-theme={prefs.theme}>
      <header className="kk-bar">
        <div className="kk-title">
          <Icon aria-hidden />
          <div>
            <strong>{NAMES[screen]}</strong>
            <span>{data?.venue.name}</span>
          </div>
        </div>
        <div className="kk-counts" aria-live="polite">
          <span>
            <b>{making.length}</b> to make
          </span>
          <span className="is-ready">
            <b>{ready.length}</b> ready
          </span>
        </div>
        <div className="kk-tools">
          <span className="kk-clock">{new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
          <button type="button" aria-label={prefs.muted ? "Turn sound on" : "Turn sound off"} onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}>
            {prefs.muted ? <BellOff aria-hidden /> : <BellRing aria-hidden />}
          </button>
          <button type="button" aria-label="Sound and screen settings" onClick={() => setShowSettings(true)}>
            {prefs.theme === "dark" ? <Moon aria-hidden /> : <Sun aria-hidden />}
          </button>
          <button type="button" aria-label="Full screen" onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}>
            <Maximize2 aria-hidden />
          </button>
        </div>
      </header>

      {offline && (
        <p className="kk-offline" role="status">
          Can't reach the internet. Trying again… {lastOk ? `Last update ${clock(new Date(lastOk).toISOString())}.` : ""}
        </p>
      )}

      {(data?.low ?? []).length > 0 && (
        <p className="kk-low" role="status">
          <b>Running low:</b>
          {data!.low!.map((x) => (
            <span key={x.name}>
              {x.name} · {x.stock === 0 ? "sold out" : `${x.stock} left`}
            </span>
          ))}
        </p>
      )}
      {making.length === 0 ? (
        <div className="kk-empty">
          <Check aria-hidden />
          <p>All caught up. New orders will appear here.</p>
        </div>
      ) : (
        <section className="kk-grid" aria-label="Orders to make">
          {making.map((t) => {
            const m = minsSince(t.created_at, now);
            const level = m >= target ? "late" : m >= target * 0.6 ? "warn" : "ok";
            const isNew = fresh[t.id] && now - fresh[t.id]! < 60000;
            const other = screen !== "all" && t.station_done ? Object.keys(t.station_done).filter((st) => st !== screen) : [];
            return (
              <article key={t.id} className={`kk-ticket is-${level}${isNew ? " is-new" : ""}`}>
                <header>
                  <div>
                    <h2>{t.table}</h2>
                    <span>
                      {clock(t.created_at)}
                      {t.guest ? ` · ${t.guest}` : ""}
                    </span>
                  </div>
                  <div className="kk-timer" aria-label={`Waiting ${m} minutes`}>
                    {m}
                    <small>min</small>
                  </div>
                </header>
                {isNew && <p className="kk-new">New</p>}
                <ul className="kk-lines">
                  {t.lines.map((l, i) => {
                    const id = `${t.id}:${i}`;
                    return (
                      <li key={id}>
                        <button type="button" className={ticked[id] ? "is-ticked" : ""} onClick={() => setTicked((x) => ({ ...x, [id]: !x[id] }))} aria-pressed={!!ticked[id]}>
                          <b>{l.qty}×</b>
                          <span>
                            {l.name}
                            {screen === "all" && <em className="kk-st">{l.station === "bar" ? "Bar" : "Kitchen"}</em>}
                            {l.note && <i className="kk-note">{l.note}</i>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {t.note && <p className="kk-order-note">“{t.note}”</p>}
                {other.length > 0 && <p className="kk-other">{other.map((st) => (st === "bar" ? "Bar" : "Kitchen")).join(" and ")} part ready</p>}
                <footer>
                  {t.status === "accepted" ? (
                    <>
                      <button type="button" className="kk-btn is-start" disabled={busy[t.id]} onClick={() => void mark(t, "start")}>
                        Start
                      </button>
                      <button type="button" className="kk-btn is-ready" disabled={busy[t.id]} onClick={() => void mark(t, "ready")}>
                        <Check aria-hidden /> Ready
                      </button>
                    </>
                  ) : (
                    <button type="button" className="kk-btn is-ready is-wide" disabled={busy[t.id]} onClick={() => void mark(t, "ready")}>
                      <Check aria-hidden /> Ready
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </section>
      )}

      {ready.length > 0 && (
        <section className="kk-ready" aria-label="Ready, waiting for a waiter">
          <h3>Ready · waiting for a waiter</h3>
          <ul>
            {ready.map((t) => (
              <li key={t.id}>
                <b>{t.table}</b>
                <span>{t.lines.reduce((n, l) => n + l.qty, 0)} items</span>
                <button type="button" onClick={() => void mark(t, "undo")} disabled={busy[t.id]} aria-label={`Not ready yet: ${t.table}`}>
                  <RotateCcw aria-hidden /> Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showSettings && (
        <div className="kk-modal" role="dialog" aria-modal="true" aria-label="Screen settings" onClick={(e) => e.target === e.currentTarget && setShowSettings(false)}>
          <div className="kk-sheet">
            <h2>This screen</h2>
            <label>
              Sound
              <div className="kk-row">
                <select value={prefs.sound} onChange={(e) => setPrefs({ ...prefs, sound: e.target.value as SoundId })}>
                  {SOUNDS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => playSound({ ...prefs, muted: false })}>
                  Test
                </button>
              </div>
            </label>
            <label>
              Volume {Math.round(prefs.volume * 100)}%
              <input type="range" min={10} max={100} step={10} value={Math.round(prefs.volume * 100)} onChange={(e) => setPrefs({ ...prefs, volume: Number(e.target.value) / 100 })} />
            </label>
            <label className="kk-check">
              <input type="checkbox" checked={prefs.lateRepeat} onChange={(e) => setPrefs({ ...prefs, lateRepeat: e.target.checked })} />
              Remind me once a minute about late orders (after {target} min)
            </label>
            <div className="kk-themes" role="radiogroup" aria-label="Screen look">
              {(["dark", "light", "bright"] as BoardTheme[]).map((th) => (
                <button key={th} type="button" role="radio" aria-checked={prefs.theme === th} className={prefs.theme === th ? "is-on" : ""} onClick={() => setPrefs({ ...prefs, theme: th })}>
                  {th === "dark" ? "Dark" : th === "light" ? "Light" : "High contrast"}
                </button>
              ))}
            </div>
            <button type="button" className="kk-btn is-ready is-wide" onClick={() => setShowSettings(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
