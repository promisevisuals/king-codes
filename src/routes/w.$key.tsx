/**
 * King Codes Dine waiter page: /w/<venue waiter key>
 * A waiter opens the venue's waiter link once, types their name, and turns on alerts.
 * Their phone then buzzes for waiter calls, payment requests, orders ready and new orders,
 * even when it is locked. On this page they claim calls ("I'm on it"), accept orders and mark them served.
 * No password: the waiter's own secret token is kept on their phone. The manager can remove a waiter at any time.
 */
import { createFileRoute } from "@tanstack/react-router";
import { AlarmClock, BellOff, BellRing, Check, ChefHat, CreditCard, Receipt, Settings2, Smartphone, UtensilsCrossed, Volume2, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type CallKind, money, pushPublicKey, waiterAct, waiterJoin, waiterPushSub, waiterSave, waiterTest, type WaiterView, waiterView } from "@/lib/api/dine";
import { type DevicePrefs, loadPrefs, playSound, savePrefs, SOUNDS, type SoundId } from "@/lib/dine-device";

export const Route = createFileRoute("/w/$key")({ component: WaiterPage });

const tokenKey = (key: string) => `kc-waiter-${key}`;
const CALL_TEXT: Record<CallKind, string> = {
  waiter: "is calling you",
  pos: "wants to pay by card · bring the POS",
  cash: "wants to pay cash",
  receipt: "sent a transfer receipt · tell the manager",
  chase: "is asking about their order",
};
const mins = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
const vibrate = (p: number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* not supported */
  }
};

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
type AlertState = "unsupported" | "ios-install" | "denied" | "off" | "on";

function alertSupport(): AlertState {
  if (typeof window === "undefined") return "off";
  if (isIOS() && !isStandalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "off";
}

function WaiterPage() {
  const { key } = Route.useParams();
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(tokenKey(key));
    } catch {
      return null;
    }
  });

  // Point the home-screen icon at this waiter page (iPhone needs an installed app for alerts).
  useEffect(() => {
    try {
      localStorage.setItem("kc-waiter-last", key);
    } catch {
      /* private mode */
    }
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (link) link.href = "/waiter.webmanifest";
    let meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (meta) meta.content = "Waiter";
    else {
      meta = document.createElement("meta");
      meta.name = "apple-mobile-web-app-title";
      meta.content = "Waiter";
      document.head.appendChild(meta);
    }
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  }, [key]);

  if (!token) return <Join waiterKey={key} onJoined={setToken} />;
  return (
    <Board
      token={token}
      onSignedOut={() => {
        try {
          localStorage.removeItem(tokenKey(key));
        } catch {
          /* ignore */
        }
        setToken(null);
      }}
    />
  );
}

function Join({ waiterKey, onJoined }: { waiterKey: string; onJoined: (t: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr("Type your name.");
    setBusy(true);
    setErr("");
    try {
      const t = await waiterJoin(waiterKey, name.trim());
      try {
        localStorage.setItem(tokenKey(waiterKey), t);
      } catch {
        /* private mode: works until the tab closes */
      }
      onJoined(t);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "That didn't work. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="kw-page kw-center">
      <form className="kw-join" onSubmit={submit}>
        <UtensilsCrossed aria-hidden className="kw-join-icon" />
        <h1>Join as a waiter</h1>
        <p>Your phone will buzz when a table calls you, wants to pay, or when their food is ready.</p>
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="e.g. Musa" autoFocus />
        </label>
        {err && <p className="kw-err">{err}</p>}
        <button type="submit" className="kw-primary" disabled={busy}>
          {busy ? "Joining…" : "Join"}
        </button>
        <small>Guests and other staff will see your first name when you take a table's call.</small>
      </form>
    </main>
  );
}

function Board({ token, onSignedOut }: { token: string; onSignedOut: () => void }) {
  const [data, setData] = useState<WaiterView | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [alerts, setAlerts] = useState<AlertState>(alertSupport);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertMsg, setAlertMsg] = useState("");
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [settings, setSettings] = useState(false);
  const [prefs, setPrefsState] = useState<DevicePrefs>(() => loadPrefs("-waiter", { sound: "dingdong" }));
  const prefsRef = useRef(prefs);
  const setPrefs = (p: DevicePrefs) => {
    prefsRef.current = p;
    setPrefsState(p);
    savePrefs(p, "-waiter");
  };
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await waiterView(token);
      // Alert (sound + buzz) for anything new while the page is open.
      const keys = [...d.calls.map((c) => "c" + c.id), ...d.orders.filter((o) => o.ready).map((o) => "r" + o.id), ...d.orders.filter((o) => o.status === "pending").map((o) => "n" + o.id)];
      if (seen.current && document.visibilityState === "visible") {
        const added = keys.filter((k) => !seen.current!.has(k));
        if (added.length) {
          playSound(prefsRef.current);
          vibrate(added.some((k) => k.startsWith("c")) ? [400, 150, 400, 150, 400] : [250, 100, 250]);
        }
      }
      seen.current = new Set(keys);
      setData(d);
      setOffline(false);
      document.title = `Waiter · ${d.venue.name}`;
      setAlerts((a) => (a === "off" || a === "on" ? (d.me.has_push && Notification.permission === "granted" ? "on" : "off") : a));
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      if (/signed out/i.test(m)) onSignedOut();
      else setOffline(true);
    }
  }, [token, onSignedOut]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 5000);
    const c = window.setInterval(() => setNow(Date.now()), 15000);
    const onMsg = (e: MessageEvent) => e.data?.type === "kc-dine-push" && void load();
    const onVis = () => document.visibilityState === "visible" && void load();
    navigator.serviceWorker?.addEventListener("message", onMsg);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      window.clearInterval(c);
      navigator.serviceWorker?.removeEventListener("message", onMsg);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  const turnOnAlerts = async () => {
    setAlertBusy(true);
    setAlertMsg("");
    try {
      playSound({ ...prefs, muted: false }); // unlock sound on this tap too
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setAlerts(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const pub = await pushPublicKey();
      if (!pub) throw new Error("Alerts are not ready on the server yet. Try again in a minute.");
      const old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe().catch(() => undefined);
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pub) });
      await waiterPushSub(token, sub.toJSON());
      await waiterTest(token);
      setAlerts("on");
      setAlertMsg("Done. You should get a test alert now.");
      void load();
    } catch (e) {
      setAlertMsg(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setAlertBusy(false);
    }
  };

  const act = async (action: Parameters<typeof waiterAct>[1], id: string) => {
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      await waiterAct(token, action, id);
      await load();
    } catch {
      setOffline(true);
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  };

  const tableName = useMemo(() => {
    const m = new Map((data?.tables ?? []).map((t) => [t.id, t.name]));
    return (id: string) => m.get(id) ?? "Table";
  }, [data]);

  if (!data) {
    return (
      <main className="kw-page kw-center">
        <p className="kw-mute">{offline ? "Can't reach the internet. Trying again…" : "Loading…"}</p>
      </main>
    );
  }

  const myTables = data.me.tables ? data.tables.filter((t) => data.me.tables!.includes(t.id)) : data.tables;
  const ready = data.orders.filter((o) => o.ready && o.status !== "pending");
  const fresh = data.orders.filter((o) => o.status === "pending");
  const cooking = data.orders.filter((o) => !o.ready && o.status !== "pending");
  const nothing = data.calls.length + ready.length + fresh.length === 0;

  return (
    <main className="kw-page">
      <header className="kw-bar">
        <div>
          <strong>{data.venue.name}</strong>
          <span>
            {data.me.name} · {data.me.tables ? `${myTables.length} table${myTables.length === 1 ? "" : "s"}` : "All tables"}
          </span>
        </div>
        <span className={`kw-pill ${alerts === "on" ? "is-on" : ""}`}>
          {alerts === "on" ? <BellRing aria-hidden /> : <BellOff aria-hidden />}
          {alerts === "on" ? "Alerts on" : "Alerts off"}
        </span>
        <button type="button" className="kw-icon" aria-label="Settings" onClick={() => setSettings(true)}>
          <Settings2 aria-hidden />
        </button>
      </header>

      {offline && <p className="kw-offline">Can't reach the internet. Trying again…</p>}

      {alerts !== "on" && (
        <section className="kw-alertbox">
          <Smartphone aria-hidden />
          {alerts === "ios-install" ? (
            <div>
              <b>On iPhone, add this page to your Home Screen first</b>
              <p>Tap the Share button, then “Add to Home Screen”. Open “Waiter” from your Home Screen and turn on alerts there.</p>
            </div>
          ) : alerts === "denied" ? (
            <div>
              <b>Alerts are blocked on this phone</b>
              <p>Open your browser's settings for this site, allow Notifications, then come back and reload this page.</p>
            </div>
          ) : alerts === "unsupported" ? (
            <div>
              <b>This browser can't show alerts</b>
              <p>Open this link in Chrome. Until then, keep this page open: it will ring and buzz for you.</p>
            </div>
          ) : (
            <div>
              <b>Turn on alerts so your phone buzzes</b>
              <p>Even when your phone is locked or in your pocket.</p>
              <button type="button" className="kw-primary" disabled={alertBusy} onClick={() => void turnOnAlerts()}>
                {alertBusy ? "Turning on…" : "Turn on alerts"}
              </button>
            </div>
          )}
        </section>
      )}
      {alertMsg && <p className="kw-note">{alertMsg}</p>}

      {nothing && (
        <div className="kw-empty">
          <Check aria-hidden />
          <p>Nothing needs you right now.</p>
        </div>
      )}

      {data.calls.length > 0 && (
        <section className="kw-section">
          <h2>Needs you</h2>
          {data.calls.map((c) => {
            const mine = c.claimed_by === data.me.name;
            const Icon = c.kind === "waiter" ? BellRing : c.kind === "receipt" ? Receipt : c.kind === "chase" ? AlarmClock : CreditCard;
            return (
              <article key={c.id} className={`kw-card kw-call is-${c.kind}${c.claimed_by && !mine ? " is-taken" : ""}`}>
                <Icon aria-hidden className="kw-call-icon" />
                <div className="kw-grow">
                  <b>{tableName(c.table_id)}</b> {CALL_TEXT[c.kind]}
                  {c.amount ? <b className="kw-amt"> {money(c.amount, data.venue.currency)}</b> : null}
                  <span className="kw-meta">
                    {mins(c.created_at, now)} min ago
                    {c.claimed_by ? ` · ${mine ? "You're on it" : `${c.claimed_by} is on it`}` : ""}
                  </span>
                </div>
                <div className="kw-actions">
                  {!c.claimed_by && (
                    <button type="button" className="kw-primary" disabled={busy[c.id]} onClick={() => void act("claim", c.id)}>
                      I'm on it
                    </button>
                  )}
                  {(mine || c.claimed_by) && (
                    <button type="button" className={mine ? "kw-primary" : "kw-ghost"} disabled={busy[c.id]} onClick={() => void act("done", c.id)}>
                      <Check aria-hidden /> Done
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {ready.length > 0 && (
        <section className="kw-section">
          <h2>Ready to serve</h2>
          {ready.map((o) => (
            <article key={o.id} className="kw-card kw-ready">
              <div className="kw-grow">
                <b>{tableName(o.table_id)}</b>
                <ul className="kw-items">
                  {o.items.map((l, i) => (
                    <li key={i}>
                      {l.qty}× {l.name}
                      {l.note ? <em> · {l.note}</em> : null}
                    </li>
                  ))}
                </ul>
              </div>
              <button type="button" className="kw-primary is-ok" disabled={busy[o.id]} onClick={() => void act("served", o.id)}>
                <Check aria-hidden /> Served
              </button>
            </article>
          ))}
        </section>
      )}

      {fresh.length > 0 && (
        <section className="kw-section">
          <h2>New orders</h2>
          {fresh.map((o) => {
            const late = mins(o.created_at, now) >= data.venue.accept_min;
            return (
              <article key={o.id} className={`kw-card kw-new${late ? " is-late" : ""}`}>
                <div className="kw-grow">
                  <b>{tableName(o.table_id)}</b>
                  <span className="kw-meta">{mins(o.created_at, now)} min ago{late ? " · waiting to be accepted" : ""}</span>
                  <ul className="kw-items">
                    {o.items.map((l, i) => (
                      <li key={i}>
                        {l.qty}× {l.name}
                        {l.note ? <em> · {l.note}</em> : null}
                      </li>
                    ))}
                  </ul>
                  {o.note && <p className="kw-onote">“{o.note}”</p>}
                </div>
                <div className="kw-actions is-col">
                  <button type="button" className="kw-primary" disabled={busy[o.id]} onClick={() => void act("accept", o.id)}>
                    Accept
                  </button>
                  <button type="button" className="kw-ghost" disabled={busy[o.id]} onClick={() => void act("reject", o.id)}>
                    <X aria-hidden /> Reject
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {cooking.length > 0 && (
        <section className="kw-section">
          <h2>Being made</h2>
          <ul className="kw-cooking">
            {cooking.map((o) => {
              const m = mins(o.created_at, now);
              return (
                <li key={o.id} className={m >= data.venue.serve_min ? "is-late" : ""}>
                  <ChefHat aria-hidden />
                  <b>{tableName(o.table_id)}</b>
                  <span>{o.items.reduce((n, l) => n + l.qty, 0)} items</span>
                  <span className="kw-mins">{m} min</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="kw-section">
        <h2>{data.me.tables ? "My tables" : "Tables"}</h2>
        <ul className="kw-tables">
          {myTables.map((t) => (
            <li key={t.id} className={t.open ? (t.payment === "paid" ? "is-paid" : "is-open") : ""}>
              <b>{t.name}</b>
              <span>{t.open ? money(t.bill, data.venue.currency) : "Free"}</span>
              {t.open && t.payment && t.payment !== "unpaid" && <small>{t.payment === "paid" ? "Paid" : t.payment === "receipt_uploaded" ? "Receipt sent" : "Wants to pay"}</small>}
            </li>
          ))}
        </ul>
        <p className="kw-mute kw-small">Payments are confirmed by the manager on the main screen.</p>
      </section>

      {settings && (
        <Settings
          data={data}
          token={token}
          prefs={prefs}
          setPrefs={setPrefs}
          alerts={alerts}
          onTest={() => void waiterTest(token).then(() => setAlertMsg("Test alert sent."))}
          onClose={() => setSettings(false)}
          onSaved={() => void load()}
          onLeave={async () => {
            await waiterPushSub(token, null).catch(() => undefined);
            onSignedOut();
          }}
        />
      )}
    </main>
  );
}

function Settings({
  data,
  token,
  prefs,
  setPrefs,
  alerts,
  onTest,
  onClose,
  onSaved,
  onLeave,
}: {
  data: WaiterView;
  token: string;
  prefs: DevicePrefs;
  setPrefs: (p: DevicePrefs) => void;
  alerts: AlertState;
  onTest: () => void;
  onClose: () => void;
  onSaved: () => void;
  onLeave: () => void;
}) {
  const [name, setName] = useState(data.me.name);
  const [all, setAll] = useState(!data.me.tables);
  const [picked, setPicked] = useState<string[]>(data.me.tables ?? []);
  const [notify, setNotify] = useState(data.me.notify);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await waiterSave(token, name, all || picked.length === 0 ? null : picked, notify);
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="kw-modal" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="kw-sheet">
        <header>
          <h2>Settings</h2>
          <button type="button" className="kw-icon" aria-label="Close" onClick={onClose}>
            <X aria-hidden />
          </button>
        </header>
        <label className="kw-field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>

        <fieldset className="kw-field">
          <legend>Tables I cover</legend>
          <label className="kw-check">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> All tables
          </label>
          {!all && (
            <div className="kw-chips">
              {data.tables.map((t) => {
                const on = picked.includes(t.id);
                return (
                  <button key={t.id} type="button" aria-pressed={on} className={on ? "is-on" : ""} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}>
                    {t.name}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        <fieldset className="kw-field">
          <legend>Alert me for</legend>
          <label className="kw-check">
            <input type="checkbox" checked={notify.calls} onChange={(e) => setNotify({ ...notify, calls: e.target.checked })} /> Waiter calls and payments
          </label>
          <label className="kw-check">
            <input type="checkbox" checked={notify.ready} onChange={(e) => setNotify({ ...notify, ready: e.target.checked })} /> Food and drinks ready
          </label>
          <label className="kw-check">
            <input type="checkbox" checked={notify.new} onChange={(e) => setNotify({ ...notify, new: e.target.checked })} /> New orders
          </label>
        </fieldset>

        <fieldset className="kw-field">
          <legend>Sound while this page is open</legend>
          <div className="kw-row">
            <select value={prefs.sound} onChange={(e) => setPrefs({ ...prefs, sound: e.target.value as SoundId })}>
              {SOUNDS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
            <button type="button" className="kw-ghost" onClick={() => playSound({ ...prefs, muted: false })}>
              <Volume2 aria-hidden /> Test
            </button>
          </div>
          <input type="range" min={10} max={100} step={10} value={Math.round(prefs.volume * 100)} onChange={(e) => setPrefs({ ...prefs, volume: Number(e.target.value) / 100 })} aria-label="Volume" />
          <small className="kw-mute">When your phone is locked, it uses your phone's own notification sound and vibration.</small>
        </fieldset>

        {alerts === "on" && (
          <button type="button" className="kw-ghost" onClick={onTest}>
            <BellRing aria-hidden /> Send me a test alert
          </button>
        )}
        <button type="button" className="kw-primary" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="kw-link" onClick={onLeave}>
          Leave this venue on this phone
        </button>
      </div>
    </div>
  );
}
