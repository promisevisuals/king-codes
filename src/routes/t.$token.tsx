/**
 * Guest page for King Codes Dine: what someone sees after scanning the QR code on their table.
 * Welcome → menu → cart → order. Then "Your table": live order status, the bill, call a waiter, pay.
 * No sign-in. The table's secret token in the address is the only key, and the server checks every price.
 */
import { createFileRoute } from "@tanstack/react-router";
import { BellRing, Cake, Check, Gift, Sparkles, ChevronLeft, Copy, CreditCard, Landmark, Minus, Plus, Receipt, ShoppingBag, Star, Upload, UtensilsCrossed, Wallet, X } from "lucide-react";
import { type CSSProperties, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type Lang, LANG_NAMES, LangContext, startLang, translate, useT } from "@/lib/dine-i18n";
import { cardUrl, memberJoin, memberRedeem, memberView, type MemberCard, saveCard, savedCard } from "@/lib/api/dine";
import { billSums, type GuestView, guestCall, guestCancelPayment, guestPay, guestView, money, type PayMethod, placeOrder, rateVisit, shrinkImage } from "@/lib/api/dine";

export const Route = createFileRoute("/t/$token")({ component: GuestPage });

type Cart = Record<string, { qty: number; note: string }>;
const STATUS: Record<string, { label: string; step: number }> = {
  pending: { label: "Sent. Waiting for the staff to confirm", step: 0 },
  accepted: { label: "Confirmed", step: 1 },
  preparing: { label: "Being prepared", step: 2 },
  served: { label: "Served", step: 3 },
  rejected: { label: "Not accepted. Please ask a waiter", step: -1 },
};
const STEPS = ["Sent", "Confirmed", "Preparing", "Served"];

function deviceId() {
  try {
    let id = localStorage.getItem("kc-dine-device");
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("kc-dine-device", id);
    }
    return id;
  } catch {
    return "";
  }
}

function GuestPage() {
  const { token } = Route.useParams();
  // Weak network: show the menu from the last visit straight away, then refresh it.
  const cacheKey = `kc-dine-cache-${token}`;
  const [data, setData] = useState<GuestView | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(cacheKey) || "null") as GuestView | null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [langChoice, setLangChoice] = useState<Lang | null>(null);
  const [photos, setPhotos] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("kc-dine-photos");
      if (saved) return saved === "on";
    } catch {
      /* private mode */
    }
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !(c?.saveData || /2g/.test(c?.effectiveType ?? ""));
  });
  const [view, setView] = useState<"menu" | "table">("menu");
  const [cat, setCat] = useState("");
  const [cart, setCart] = useState<Cart>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`kc-dine-cart-${token}`) || "{}") as Cart;
    } catch {
      return {};
    }
  });
  const [sheet, setSheet] = useState<"" | "cart" | "pay" | "join">("");
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await guestView(token);
      setData(d);
      setError("");
      setOffline(false);
      document.title = `${d.venue.name} · ${d.table.name}`;
      try {
        localStorage.setItem(cacheKey, JSON.stringify(d));
      } catch {
        /* storage full or private mode */
      }
    } catch (e) {
      // No connection (fetch failed) vs. a real answer from the server (e.g. table code switched off).
      const network = e instanceof TypeError || !(e instanceof Error) || /fetch|network|load failed/i.test(e.message);
      if (network) setOffline(true);
      else {
        setError(e instanceof Error ? e.message : "This table code isn't working.");
        try {
          localStorage.removeItem(cacheKey);
        } catch {
          /* ignore */
        }
        setData(null);
      }
    }
  }, [token, cacheKey]);

  // Refresh often while something is happening at the table, slowly otherwise (saves data on weak networks).
  const busyRef = useRef(false);
  busyRef.current = !!data?.visit && (data.visit.orders.some((o) => o.status !== "served" && o.status !== "rejected") || data.visit.open_calls.length > 0 || (data.visit.payments ?? []).some((p) => p.status === "requested" || p.status === "receipt"));
  useEffect(() => {
    let timer = 0;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState === "visible") await load();
      if (!stop) timer = window.setTimeout(tick, busyRef.current ? 6000 : 20000);
    };
    void tick();
    const again = () => void load();
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      stop = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  useEffect(() => {
    try {
      sessionStorage.setItem(`kc-dine-cart-${token}`, JSON.stringify(cart));
    } catch {
      /* private mode */
    }
  }, [cart, token]);

  // Rewards card kept on this phone (one per venue)
  const [member, setMember] = useState<MemberCard | null>(null);
  const vid = data?.venue.rid ?? data?.venue.vid; // brand-wide card when branches share rewards
  const rewardsOn = !!data?.venue.rewards;
  const memberKey = `${data?.visit?.id ?? ""}:${data?.visit?.payment ?? ""}:${data?.visit?.total ?? 0}:${data?.visit?.points_used ?? 0}`;
  const loadMember = useCallback(async () => {
    const card = savedCard(vid);
    if (!rewardsOn || !card || !vid) return setMember(null);
    try {
      const m = await memberView(token, card);
      if (m?.missing) {
        saveCard(vid, null);
        setMember(null);
      } else setMember(m);
    } catch {
      /* keep what we have */
    }
  }, [token, vid, rewardsOn]);
  useEffect(() => {
    void loadMember();
  }, [loadMember, memberKey]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2600);
  };

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const i of data?.items ?? []) if (!seen.includes(i.category)) seen.push(i.category);
    return seen;
  }, [data]);

  const lang: Lang = langChoice ?? startLang((data?.venue.langs as Lang[] | undefined) ?? ["en", "ha", "pcm"]);
  const t = (en: string, vars?: Record<string, string | number>) => translate(lang, en, vars);
  if (error && !data) {
    return (
      <main className="kd-page kd-center">
        <div className="kd-card kd-empty">
          <UtensilsCrossed aria-hidden />
          <h1>{t("Table code not working")}</h1>
          <p>{t(error)}</p>
          <p className="kd-mute">{t("Please ask a member of staff for help.")}</p>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="kd-page kd-center">
        <div className="kd-loading" aria-label={t("Loading menu")} />
        {offline && <p className="kd-mute kd-pad">{t("Couldn't reach the staff. Please wave to a waiter.")}</p>}
      </main>
    );
  }

  const { venue, table, items, visit } = data;
  const cur = venue.currency;
  const accentStyle = { "--kd-accent": venue.accent } as CSSProperties;
  const count = Object.values(cart).reduce((n, l) => n + l.qty, 0);
  const cartTotal = Object.entries(cart).reduce((n, [id, l]) => n + (items.find((i) => i.id === id)?.price ?? 0) * l.qty, 0);
  const setQty = (id: string, qty: number) =>
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else {
        const left = items.find((i) => i.id === id)?.left;
        next[id] = { qty: Math.min(50, left ?? 50, qty), note: c[id]?.note ?? "" };
      }
      return next;
    });
  const activeOrders = visit?.orders.filter((o) => o.status !== "served" && o.status !== "rejected").length ?? 0;
  const offered = ((venue.langs as Lang[] | undefined) ?? ["en", "ha", "pcm"]).filter((l) => l in LANG_NAMES);
  const pickLang = (l: Lang) => {
    setLangChoice(l);
    try {
      localStorage.setItem("kc-dine-lang", l);
    } catch {
      /* private mode */
    }
  };
  const vt = venue.tr?.[lang] as { welcome?: string; tagline?: string } | undefined;
  const hasPhotos = items.some((i) => i.photo_url);

  return (
    <LangContext.Provider value={lang}>
    <main className="kd-page" style={accentStyle} lang={lang === "pcm" ? "pcm" : lang}>
      <header className="kd-hero" style={venue.cover_url ? { backgroundImage: `linear-gradient(180deg, rgba(10,8,14,.35), rgba(10,8,14,.88)), url(${venue.cover_url})` } : undefined}>
        <div className="kd-hero-top">
          {venue.logo_url ? <img src={venue.logo_url} alt="" className="kd-logo" /> : <span className="kd-logo kd-logo-letter">{venue.name.slice(0, 1)}</span>}
          <span className="kd-table-chip">{table.name}</span>
        </div>
        <h1>{venue.name}</h1>
        {(vt?.tagline || venue.tagline) && <p className="kd-tagline">{vt?.tagline || venue.tagline}</p>}
        {(vt?.welcome || venue.welcome) && <p className="kd-welcome">{vt?.welcome || venue.welcome}</p>}
        {!venue.accepting && <p className="kd-closed">{t("Ordering from the table is paused right now. A waiter will take your order.")}</p>}
        {offered.length > 1 && (
          <div className="kd-langs" role="radiogroup" aria-label={t("Language")}>
            {offered.map((l) => (
              <button key={l} type="button" role="radio" aria-checked={lang === l} className={lang === l ? "is-on" : ""} onClick={() => pickLang(l)}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        )}
      </header>
      {offline && <p className="kd-offline" role="status">{t("No internet. You're seeing the menu from your last visit.")}</p>}

      <nav className="kd-tabs" aria-label="Sections">
        <button type="button" className={view === "menu" ? "is-on" : ""} onClick={() => setView("menu")}>
          {t("Menu")}
        </button>
        <button type="button" className={view === "table" ? "is-on" : ""} onClick={() => setView("table")}>
          {t("Your table")}
          {visit ? ` · ${money(visit.total, cur)}` : ""}
          {activeOrders > 0 && <span className="kd-dot" aria-label={t("{n} orders in progress", { n: activeOrders })} />}
        </button>
      </nav>

      {view === "menu" ? (
        <section className="kd-menu">
          {categories.length > 1 && (
            <div className="kd-cats" role="tablist">
              <button type="button" className={!cat ? "is-on" : ""} onClick={() => setCat("")}>
                {t("All")}
              </button>
              {categories.map((c) => (
                <button type="button" key={c} className={cat === c ? "is-on" : ""} onClick={() => setCat(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <RewardsStrip data={data} member={member} onJoin={() => setSheet("join")} />
          {items.length === 0 && <p className="kd-mute kd-pad">{t("The menu is being updated. Please ask a waiter.")}</p>}
          {hasPhotos && !photos && (
            <p className="kd-datasaver">
              {t("Photos are off to save data.")}{" "}
              <button type="button" onClick={() => { setPhotos(true); try { localStorage.setItem("kc-dine-photos", "on"); } catch { /* ignore */ } }}>
                {t("Show photos")}
              </button>
            </p>
          )}
          {(cat ? [cat] : categories).map((c) => (
            <div key={c} className="kd-cat-block">
              <h2>{c}</h2>
              <ul className="kd-items">
                {items
                  .filter((i) => i.category === c)
                  .map((i) => {
                    const qty = cart[i.id]?.qty ?? 0;
                    const tr = i.tr?.[lang] as { name?: string; description?: string } | undefined;
                    const name = tr?.name || i.name;
                    const desc = tr?.description || i.description;
                    return (
                      <li key={i.id} className={`kd-item${i.available ? "" : " is-out"}`}>
                        {i.photo_url && photos && <img src={i.photo_url} alt="" className="kd-item-photo" loading="lazy" decoding="async" width={72} height={72} />}
                        <div className="kd-item-text">
                          <strong>{name}</strong>
                          {tr?.name && tr.name !== i.name && <small className="kd-item-en">{i.name}</small>}
                          {desc && <span>{desc}</span>}
                          <b className="kd-price">
                            {money(i.price, cur)}
                            {i.available && i.left != null && i.left > 0 && <em className="kd-left-badge">{t("Only {n} left", { n: i.left })}</em>}
                          </b>
                        </div>
                        <div className="kd-item-act">
                          {!i.available ? (
                            <span className="kd-out">{t("Sold out")}</span>
                          ) : qty === 0 ? (
                            <button type="button" className="kd-add" disabled={!venue.accepting} onClick={() => setQty(i.id, 1)} aria-label={t("Add {name}", { name })}>
                              <Plus aria-hidden /> {t("Add")}
                            </button>
                          ) : (
                            <div className="kd-stepper">
                              <button type="button" onClick={() => setQty(i.id, qty - 1)} aria-label={t("One less {name}", { name })}>
                                <Minus aria-hidden />
                              </button>
                              <span aria-live="polite">{qty}</span>
                              <button type="button" disabled={i.left != null && qty >= i.left} onClick={() => setQty(i.id, qty + 1)} aria-label={t("One more {name}", { name })}>
                                <Plus aria-hidden />
                              </button>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </section>
      ) : (
        <TableView data={data} token={token} reload={load} flash={flash} openPay={() => setSheet("pay")} goMenu={() => setView("menu")} member={member} reloadMember={loadMember} onJoin={() => setSheet("join")} />
      )}

      <div className="kd-actions">
        <CallButton token={token} kind="waiter" active={visit?.open_calls.includes("waiter") ?? false} reload={load} flash={flash} />
        {visit && visit.total > 0 && visit.payment !== "paid" && billSums(visit.total, visit.payments ?? []).left > 0 && (
          <button type="button" className="kd-ghost-btn" onClick={() => setSheet("pay")}>
            <Wallet aria-hidden /> {t("Pay")}
          </button>
        )}
      </div>

      {count > 0 && view === "menu" && (
        <button type="button" className="kd-cartbar" onClick={() => setSheet("cart")}>
          <ShoppingBag aria-hidden />
          <span>{count === 1 ? t("View order · 1 item") : t("View order · {n} items", { n: count })}</span>
          <b>{money(cartTotal, cur)}</b>
        </button>
      )}

      {sheet === "cart" && (
        <CartSheet
          data={data}
          cart={cart}
          setCart={setCart}
          setQty={setQty}
          total={cartTotal}
          token={token}
          onClose={() => setSheet("")}
          onDone={() => {
            setCart({});
            setSheet("");
            setView("table");
            flash(t("Order sent to the staff"));
            void load();
          }}
        />
      )}
      {sheet === "join" && (
        <JoinSheet
          data={data}
          token={token}
          onClose={() => setSheet("")}
          onJoined={(card) => {
            if (vid) saveCard(vid, card);
            void loadMember();
          }}
        />
      )}
      {sheet === "pay" && visit && <PaySheet data={data} token={token} onClose={() => setSheet("")} reload={load} flash={flash} />}

      {toast && (
        <div className="kd-toast" role="status">
          <Check aria-hidden /> {toast}
        </div>
      )}
      <footer className="kd-foot">
        {hasPhotos && photos && (
          <button type="button" className="kd-linkbtn" onClick={() => { setPhotos(false); try { localStorage.setItem("kc-dine-photos", "off"); } catch { /* ignore */ } }}>
            {t("Hide photos")}
          </button>
        )}
        <span>
          Table ordering by <b>King Codes</b> · a PromiseVisuals app
        </span>
      </footer>
    </main>
    </LangContext.Provider>
  );
}

function CallButton({ token, kind, active, reload, flash }: { token: string; kind: "waiter"; active: boolean; reload: () => Promise<void>; flash: (m: string) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`kd-ghost-btn${active ? " is-waiting" : ""}`}
      disabled={busy || active}
      onClick={async () => {
        setBusy(true);
        try {
          await guestCall(token, kind);
          flash(t("A waiter is on the way"));
          await reload();
        } catch (e) {
          flash(e instanceof Error ? t(e.message) : t("Couldn't reach the staff. Please wave to a waiter."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <BellRing aria-hidden /> {active ? t("Waiter is coming") : t("Call a waiter")}
    </button>
  );
}

function CartSheet({
  data,
  cart,
  setCart,
  setQty,
  total,
  token,
  onClose,
  onDone,
}: {
  data: GuestView;
  cart: Cart;
  setCart: (f: (c: Cart) => Cart) => void;
  setQty: (id: string, q: number) => void;
  total: number;
  token: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { venue, items, visit } = data;
  const t = useT();
  const lang = useContext(LangContext);
  // One code per attempt to send this order: if the network drops and we retry, the server sees the same
  // code and won't make a second order. A new order later gets a new code.
  const attempt = useRef(Math.random().toString(36).slice(2, 10));
  const [slow, setSlow] = useState(false);
  const [note, setNote] = useState("");
  const [name, setName] = useState(() => localStorage.getItem("kc-dine-name") || "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const lines = Object.entries(cart)
    .map(([id, l]) => ({ ...l, item: items.find((i) => i.id === id) }))
    .filter((l) => l.item);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      if (name) localStorage.setItem("kc-dine-name", name);
      const send = () =>
        placeOrder(
          token,
          lines.map((l) => ({ id: l.item!.id, qty: l.qty, note: l.note.trim() || undefined })),
          { note: note.trim(), device: `${deviceId()}:${attempt.current}`, name: name.trim(), phone: phone.trim() },
        );
      // On a weak network, try again a few times (safe: the same attempt code never makes two orders).
      for (let tries = 0; ; tries++) {
        try {
          await send();
          break;
        } catch (e3) {
          const network = e3 instanceof TypeError || /fetch|network|load failed/i.test(e3 instanceof Error ? e3.message : "");
          if (!network || tries >= 4) throw e3;
          setSlow(true);
          await new Promise((res) => window.setTimeout(res, [2000, 4000, 8000, 12000][tries]));
        }
      }
      setSlow(false);
      onDone();
    } catch (e2) {
      setSlow(false);
      setErr(e2 instanceof Error ? t(e2.message) : t("Your order didn't go through. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={t("Your order")} onClose={onClose}>
      <form onSubmit={send} className="kd-cart">
        <ul className="kd-lines">
          {lines.map((l) => (
            <li key={l.item!.id}>
              <div className="kd-line-top">
                <strong>{(l.item!.tr?.[lang] as { name?: string } | undefined)?.name || l.item!.name}</strong>
                <b>{money(l.item!.price * l.qty, venue.currency)}</b>
              </div>
              <div className="kd-line-bottom">
                <div className="kd-stepper kd-stepper-sm">
                  <button type="button" onClick={() => setQty(l.item!.id, l.qty - 1)} aria-label={t("One less")}>
                    <Minus aria-hidden />
                  </button>
                  <span>{l.qty}</span>
                  <button type="button" onClick={() => setQty(l.item!.id, l.qty + 1)} aria-label={t("One more")}>
                    <Plus aria-hidden />
                  </button>
                </div>
                <input
                  className="kd-input kd-input-sm"
                  placeholder={t("Note, e.g. no ice")}
                  maxLength={120}
                  value={l.note}
                  onChange={(e) => setCart((c) => ({ ...c, [l.item!.id]: { ...c[l.item!.id]!, note: e.target.value } }))}
                />
              </div>
            </li>
          ))}
        </ul>
        <label className="kd-label">
          {t("Anything else for the staff?")} <span className="kd-mute">{t("(optional)")}</span>
          <textarea className="kd-input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {!visit && venue.ask_name && (
          <label className="kd-label">
            {t("Your first name")} <span className="kd-mute">{t("(optional)")}</span>
            <input className="kd-input" maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {!visit && venue.ask_phone && (
          <label className="kd-label">
            {t("Phone number")} <span className="kd-mute">{t("(optional)")}</span>
            <input className="kd-input" inputMode="tel" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        )}
        {err && <p className="kd-err">{err}</p>}
        {slow && <p className="kd-offline is-inline">{t("Weak network. Your order will be sent when the connection comes back, so you can keep this page open.")}</p>}
        <button type="submit" className="kd-primary" disabled={busy || lines.length === 0}>
          {busy ? t("Sending…") : t("Send order · {amount}", { amount: money(total, venue.currency) })}
        </button>
        <p className="kd-mute kd-small">{t("You pay at the end. Your order goes straight to the staff.")}</p>
      </form>
    </Sheet>
  );
}

function TableView({
  data,
  token,
  reload,
  flash,
  openPay,
  goMenu,
  member,
  reloadMember,
  onJoin,
}: {
  data: GuestView;
  token: string;
  reload: () => Promise<void>;
  flash: (m: string) => void;
  openPay: () => void;
  goMenu: () => void;
  member: MemberCard | null;
  reloadMember: () => Promise<void>;
  onJoin: () => void;
}) {
  const { visit, venue } = data;
  const t = useT();
  const lang = useContext(LangContext);
  const nameOf = (id: string, fallback: string) => (data.items.find((i) => i.id === id)?.tr?.[lang] as { name?: string } | undefined)?.name || fallback;
  if (!visit || visit.orders.length === 0) {
    return (
      <section className="kd-pad">
        <div className="kd-card kd-empty">
          <Receipt aria-hidden />
          <h2>{t("No orders yet")}</h2>
          <p className="kd-mute">{venue.needs_open && !visit ? t("Ask a waiter to open your table, then order from the menu.") : t("Choose from the menu and send your order. It will show here.")}</p>
          <button type="button" className="kd-primary" onClick={goMenu}>
            {t("See the menu")}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="kd-pad kd-table-view">
      {visit.orders
        .slice()
        .reverse()
        .map((o, n) => {
          const st = STATUS[o.status] ?? STATUS.pending!;
          return (
            <article key={o.id} className={`kd-card kd-order is-${o.status}`}>
              <header>
                <strong>{t("Order {n}", { n: visit.orders.length - n })}</strong>
                <span className="kd-mute">{new Date(o.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
              </header>
              {st.step >= 0 ? (
                <ol className="kd-steps" aria-label={t(st.label)}>
                  {STEPS.map((s, i) => (
                    <li key={s} className={i <= st.step ? "is-done" : ""}>
                      <span>{i < st.step || o.status === "served" ? <Check aria-hidden /> : i + 1}</span>
                      {t(s)}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="kd-err">{t(st.label)}</p>
              )}
              <ul className="kd-order-lines">
                {o.items.map((l, i) => (
                  <li key={i} className={l.unavailable ? "is-gone" : ""}>
                    <span>
                      {l.qty} × {nameOf(l.id, l.name)}
                      {l.note ? <em> · {l.note}</em> : null}
                    </span>
                    <span>{l.unavailable ? t("Finished") : money(l.price * l.qty, venue.currency)}</span>
                  </li>
                ))}
              </ul>
              {(o.status === "pending" || o.status === "accepted" || o.status === "preparing") &&
                Date.now() - new Date(o.created_at).getTime() > (venue.serve_min ?? 20) * 60000 && (
                  <ChaseButton token={token} asked={(visit.open_calls ?? []).includes("chase")} reload={reload} flash={flash} />
                )}
              {o.items.some((l) => l.unavailable) && (
                <p className="kd-sorry">
                  {t("Sorry, {items} just ran out. We've taken it off your bill. You can choose something else from the menu.", {
                    items: o.items
                      .filter((l) => l.unavailable)
                      .map((l) => nameOf(l.id, l.name))
                      .join(` ${t("and")} `),
                  })}
                </p>
              )}
            </article>
          );
        })}
      <div className="kd-card kd-bill">
        <div>
          <span>{t("Bill so far")}</span>
          <strong>{money(visit.total, venue.currency)}</strong>
        </div>
        {(visit.discount ?? 0) > 0 && (
          <p className="kd-discount">
            <span>
              <Gift aria-hidden /> {(visit.points_used ?? 0) > 0 ? t("Rewards: {n} points used", { n: visit.points_used ?? 0 }) : t("Discount")}
              {visit.discount_note ? ` · ${visit.discount_note}` : ""}
            </span>
            <b>−{money(visit.discount ?? 0, venue.currency)}</b>
          </p>
        )}
        <UsePoints data={data} token={token} member={member} reload={reload} reloadMember={reloadMember} flash={flash} onJoin={onJoin} />
        <BillParts data={data} token={token} reload={reload} />
        {(() => {
          const sums = billSums(visit.total, visit.payments ?? []);
          if (visit.payment === "paid" || (visit.total > 0 && sums.paid >= visit.total))
            return (
              <p className="kd-ok">
                <Check aria-hidden /> {t("Paid. Thank you!")}
              </p>
            );
          if (!(visit.payments ?? []).length && visit.payment === "receipt_uploaded") return <p className="kd-mute">{t("Receipt sent. The staff are checking your transfer.")}</p>;
          if (!(visit.payments ?? []).length && visit.payment === "pos_requested") return <p className="kd-mute">{t("A waiter is on the way for payment.")}</p>;
          if (sums.left <= 0) return <p className="kd-mute">{t("The whole bill is being paid. The staff will confirm.")}</p>;
          return (
            <>
              {(sums.paid > 0 || sums.waiting > 0) && (
                <p className="kd-left">
                  {t("Still to pay")} <b>{money(sums.left, venue.currency)}</b>
                </p>
              )}
              <button type="button" className="kd-primary" onClick={openPay}>
                <Wallet aria-hidden /> {(visit.payments ?? []).length ? t("Pay your part") : t("Ready to pay")}
              </button>
              {!(visit.payments ?? []).length && <p className="kd-mute kd-center-text">{t("Sharing the bill? You can split it on the next screen.")}</p>}
            </>
          );
        })()}
      </div>
      {member && member.earned_here > 0 && (
        <p className="kd-earned">
          <Sparkles aria-hidden /> {t("You earned {n} points on this visit. You now have {total}.", { n: member.earned_here, total: member.points })}
        </p>
      )}
      {(visit.payment === "paid" || visit.payment === "receipt_uploaded" || (visit.payments ?? []).some((p) => p.status !== "requested")) && !visit.rated && <RateCard token={token} visitId={visit.id} reload={reload} flash={flash} />}
    </section>
  );
}

/** Shown when an order is taking longer than the venue's target. Sends a "where is my order?" alert to staff. */
function ChaseButton({ token, asked, reload, flash }: { token: string; asked: boolean; reload: () => Promise<void>; flash: (m: string) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  if (asked) return <p className="kd-chase is-sent">{t("We've reminded the staff about your order.")}</p>;
  return (
    <div className="kd-chase">
      <span>{t("Taking longer than usual?")}</span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await guestCall(token, "chase");
            flash(t("We've reminded the staff about your order"));
            await reload();
          } catch (e) {
            flash(e instanceof Error ? t(e.message) : t("Please wave to a waiter."));
          } finally {
            setBusy(false);
          }
        }}
      >
        {t("Remind the staff")}
      </button>
    </div>
  );
}

/** Payment parts started on this phone, so the guest sees "You" and can cancel their own. */
const myPartsKey = (token: string) => `kc-dine-myparts-${token}`;
function myParts(token: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(myPartsKey(token)) || "[]") as string[];
  } catch {
    return [];
  }
}
function rememberPart(token: string, id: string) {
  try {
    localStorage.setItem(myPartsKey(token), JSON.stringify([...myParts(token), id].slice(-30)));
  } catch {
    /* private mode */
  }
}

type Split = "full" | "even" | "items" | "amount";
type Unit = { o: string; i: number; name: string; price: number; free: number };

function PaySheet({ data, token, onClose, reload, flash }: { data: GuestView; token: string; onClose: () => void; reload: () => Promise<void>; flash: (m: string) => void }) {
  const { venue, visit } = data;
  const t = useT();
  const lang = useContext(LangContext);
  const [step, setStep] = useState<"how-much" | "how" | "transfer">("how-much");
  const [split, setSplit] = useState<Split>("full");
  const [people, setPeople] = useState(2);
  const [pick, setPick] = useState<Record<string, number>>({});
  const [custom, setCustom] = useState("");
  const [payer, setPayer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const parts = visit?.payments ?? [];
  const sums = billSums(visit?.total ?? 0, parts);
  // Items still free to pay for: each line minus what other parts already cover.
  const units: Unit[] = useMemo(() => {
    if (!visit) return [];
    const taken = new Map<string, number>();
    for (const p of parts) if (p.status !== "cancelled") for (const c of p.items ?? []) taken.set(`${c.o}:${c.i}`, (taken.get(`${c.o}:${c.i}`) ?? 0) + c.q);
    return visit.orders
      .filter((o) => o.status !== "rejected")
      .flatMap((o) => o.items.map((l, i) => ({ o: o.id, i, name: (data.items.find((x) => x.id === l.id)?.tr?.[lang] as { name?: string } | undefined)?.name || l.name, price: l.price, free: l.unavailable ? 0 : l.qty - (taken.get(`${o.id}:${i}`) ?? 0) })))
      .filter((u) => u.free > 0);
  }, [visit, parts, data.items, lang]);
  if (!visit) return null;

  const share = Math.ceil(visit.total / Math.max(2, people));
  const itemsTotal = units.reduce((n, u) => n + (pick[`${u.o}:${u.i}`] ?? 0) * u.price, 0);
  const customAmt = Math.round(Number(custom.replace(/[^\d]/g, "")) || 0);
  const amount = Math.min(sums.left, split === "full" ? sums.left : split === "even" ? share : split === "items" ? itemsTotal : customAmt);
  const label =
    split === "even" ? `1 of ${people} people` : split === "amount" ? "Part of the bill" : split === "items" ? "" : undefined;
  const canGo = amount > 0 && (split !== "amount" || customAmt > 0);

  const pay = async (method: PayMethod, receipt?: string) => {
    setBusy(true);
    setErr("");
    try {
      const id = await guestPay(token, {
        method,
        split,
        amount: split === "even" || split === "amount" ? amount : undefined,
        items: split === "items" ? units.filter((u) => pick[`${u.o}:${u.i}`]).map((u) => ({ o: u.o, i: u.i, q: pick[`${u.o}:${u.i}`]! })) : undefined,
        label,
        payer: payer.trim() || undefined,
        receipt,
      });
      if (id) rememberPart(token, id);
      flash(method === "pos" ? t("A waiter is bringing the POS machine") : method === "cash" ? t("A waiter is coming for your payment") : t("Receipt sent. The staff will confirm it."));
      await reload();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? t(e.message) : t("That didn't go through. Please try again or wave to a waiter."));
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const sendReceipt = async (f: File | undefined) => {
    if (!f) return;
    try {
      await pay("transfer", await shrinkImage(f));
    } catch {
      setErr(t("The receipt didn't upload. Please try again."));
    }
  };

  const title = step === "how-much" ? t("How much are you paying?") : step === "how" ? t("How will you pay {amount}?", { amount: money(amount, venue.currency) }) : t("Pay by transfer");
  return (
    <Sheet title={title} onClose={onClose} onBack={step === "how" ? () => setStep("how-much") : step === "transfer" ? () => setStep("how") : undefined}>
      <div className="kd-paysum">
        <span>
          {t("Bill")} <b>{money(visit.total, venue.currency)}</b>
        </span>
        {sums.paid > 0 && (
          <span className="is-paid">
            {t("Paid")} <b>{money(sums.paid, venue.currency)}</b>
          </span>
        )}
        {sums.waiting > 0 && (
          <span>
            {t("Being paid")} <b>{money(sums.waiting, venue.currency)}</b>
          </span>
        )}
        <span className="is-left">
          {t("Left")} <b>{money(sums.left, venue.currency)}</b>
        </span>
      </div>

      {step === "how-much" && (
        <>
          <div className="kd-splits" role="radiogroup" aria-label={t("How much are you paying?")}>
            <SplitOption on={split === "full"} onPick={() => setSplit("full")} title={sums.paid + sums.waiting > 0 ? t("Everything that's left") : t("The whole bill")} note={money(sums.left, venue.currency)} />
            <SplitOption on={split === "even"} onPick={() => setSplit("even")} title={t("Split equally")} note={t("Everyone pays the same")}>
              {split === "even" && (
                <div className="kd-people">
                  <span>{t("Number of people")}</span>
                  <div className="kd-stepper">
                    <button type="button" aria-label={t("Fewer people")} onClick={() => setPeople((n) => Math.max(2, n - 1))}>
                      <Minus aria-hidden />
                    </button>
                    <b aria-live="polite">{people}</b>
                    <button type="button" aria-label={t("More people")} onClick={() => setPeople((n) => Math.min(30, n + 1))}>
                      <Plus aria-hidden />
                    </button>
                  </div>
                  <p>
                    {t("Each person pays {amount}", { amount: "" })}
                    <b>{money(share, venue.currency)}</b>
                    {share > sums.left ? ` ${t("(only {amount} is left)", { amount: money(sums.left, venue.currency) })}` : ""}
                  </p>
                </div>
              )}
            </SplitOption>
            <SplitOption on={split === "items"} onPick={() => setSplit("items")} title={t("Only what I had")} note={t("Choose your items")}>
              {split === "items" &&
                (units.length === 0 ? (
                  <p className="kd-mute">{t("Every item is already being paid for.")}</p>
                ) : (
                  <ul className="kd-pickitems">
                    {units.map((u) => {
                      const k = `${u.o}:${u.i}`;
                      const n = pick[k] ?? 0;
                      return (
                        <li key={k} className={n ? "is-on" : ""}>
                          <span>
                            {u.name}
                            <small>
                              {money(u.price, venue.currency)}
                              {u.free > 1 ? ` · ${t("{n} left to pay", { n: u.free })}` : ""}
                            </small>
                          </span>
                          <div className="kd-stepper is-small">
                            <button type="button" aria-label={t("One less {name}", { name: u.name })} disabled={!n} onClick={() => setPick((p) => ({ ...p, [k]: Math.max(0, n - 1) }))}>
                              <Minus aria-hidden />
                            </button>
                            <b>{n}</b>
                            <button type="button" aria-label={t("One more {name}", { name: u.name })} disabled={n >= u.free} onClick={() => setPick((p) => ({ ...p, [k]: Math.min(u.free, n + 1) }))}>
                              <Plus aria-hidden />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ))}
            </SplitOption>
            <SplitOption on={split === "amount"} onPick={() => setSplit("amount")} title={t("A different amount")} note={t("Type how much")}>
              {split === "amount" && (
                <label className="kd-amount">
                  <span>{venue.currency}</span>
                  <input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="0" aria-label={t("Amount you are paying")} autoFocus />
                </label>
              )}
            </SplitOption>
          </div>
          <label className="kd-field">
            <span>{t("Your name (optional)")}</span>
            <input value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={40} placeholder={t("So the staff know whose payment it is")} />
          </label>
          <button type="button" className="kd-primary" disabled={!canGo} onClick={() => setStep("how")}>
            {canGo ? t("Pay {amount}", { amount: money(amount, venue.currency) }) : t("Pay")}
          </button>
        </>
      )}

      {step === "how" && (
        <div className="kd-paylist">
          <button type="button" className="kd-payopt" disabled={busy} onClick={() => void pay("pos")}>
            <CreditCard aria-hidden />
            <span>
              <b>{t("Card (POS)")}</b>
              {t("A waiter brings the POS machine to you")}
            </span>
          </button>
          {venue.bank && (
            <button type="button" className="kd-payopt" onClick={() => setStep("transfer")}>
              <Landmark aria-hidden />
              <span>
                <b>{t("Bank transfer")}</b>
                {t("Copy the account, pay in your bank app, upload the receipt")}
              </span>
            </button>
          )}
          <button type="button" className="kd-payopt" disabled={busy} onClick={() => void pay("cash")}>
            <Wallet aria-hidden />
            <span>
              <b>{t("Cash")}</b>
              {t("A waiter comes to collect it")}
            </span>
          </button>
        </div>
      )}

      {step === "transfer" && (
        <div className="kd-transfer">
          <dl>
            {venue.bank?.bank && (
              <>
                <dt>{t("Bank")}</dt>
                <dd>{venue.bank.bank}</dd>
              </>
            )}
            {venue.bank?.name && (
              <>
                <dt>{t("Account name")}</dt>
                <dd>{venue.bank.name}</dd>
              </>
            )}
            <dt>{t("Account number")}</dt>
            <dd className="kd-acct">{venue.bank?.number}</dd>
          </dl>
          <button type="button" className="kd-ghost-btn kd-wide" onClick={() => void navigator.clipboard?.writeText(venue.bank?.number ?? "").then(() => setCopied(true))}>
            <Copy aria-hidden /> {copied ? t("Copied") : t("Copy account number")}
          </button>
          <ol className="kd-howto">
            <li>{t("Open your bank app and send {amount}.", { amount: money(amount, venue.currency) })}</li>
            <li>{t("Take a screenshot or download the receipt.")}</li>
            <li>{t("Upload it here. The staff will check it and confirm.")}</li>
          </ol>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void sendReceipt(e.target.files?.[0])} />
          <button type="button" className="kd-primary" disabled={busy} onClick={() => file.current?.click()}>
            <Upload aria-hidden /> {busy ? t("Uploading…") : t("Upload receipt")}
          </button>
        </div>
      )}
      {err && <p className="kd-err">{err}</p>}
    </Sheet>
  );
}

function SplitOption({ on, onPick, title, note, children }: { on: boolean; onPick: () => void; title: string; note: string; children?: ReactNode }) {
  return (
    <div className={`kd-split${on ? " is-on" : ""}`}>
      <button type="button" role="radio" aria-checked={on} onClick={onPick}>
        <span className="kd-radio" aria-hidden />
        <b>{title}</b>
        <span className="kd-mute">{note}</span>
      </button>
      {children}
    </div>
  );
}

/** The bill's parts on the "Your table" tab: who is paying what, and what's left. */
function BillParts({ data, token, reload }: { data: GuestView; token: string; reload: () => Promise<void> }) {
  const { visit, venue } = data;
  const t = useT();
  const mine = myParts(token);
  const parts = visit?.payments ?? [];
  if (!visit || parts.length === 0) return null;
  const STATUS: Record<string, string> = { requested: t("Waiting for the waiter"), receipt: t("Checking the transfer"), paid: t("Paid") };
  const METHOD: Record<string, string> = { pos: t("Card"), cash: t("Cash"), transfer: t("Transfer") };
  return (
    <ul className="kd-parts">
      {parts.map((p) => (
        <li key={p.id} className={`is-${p.status}`}>
          <div>
            <b>{money(p.amount, venue.currency)}</b>
            <span>
              {mine.includes(p.id) ? t("You") : p.payer || t("Someone")} · {METHOD[p.method]}
              {p.label ? ` · ${p.label}` : ""}
            </span>
          </div>
          <span className="kd-partstatus">
            {p.status === "paid" && <Check aria-hidden />}
            {STATUS[p.status]}
          </span>
          {mine.includes(p.id) && p.status === "requested" && (
            <button type="button" className="kd-linkbtn" onClick={() => void guestCancelPayment(token, p.id).then(reload)}>
              {t("Cancel")}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function RateCard({ token, visitId, reload, flash }: { token: string; visitId: string; reload: () => Promise<void>; flash: (m: string) => void }) {
  const t = useT();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="kd-card kd-rate">
      <h2>{t("How was the service?")}</h2>
      <div className="kd-stars" role="radiogroup" aria-label={t("Rating")}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= stars ? "is-on" : ""} onClick={() => setStars(n)}>
            <Star aria-hidden />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <>
          <textarea className="kd-input" rows={2} maxLength={600} placeholder={t("Tell us more (optional)")} value={text} onChange={(e) => setText(e.target.value)} />
          <button
            type="button"
            className="kd-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await rateVisit(token, visitId, stars, text);
                flash(t("Thank you for your feedback"));
                await reload();
              } catch {
                flash(t("Couldn't send your rating"));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Send")}
          </button>
        </>
      )}
    </div>
  );
}

/** Offers running now, and the guest's rewards card (or an invitation to join). */
function RewardsStrip({ data, member, onJoin }: { data: GuestView; member: MemberCard | null; onJoin: () => void }) {
  const t = useT();
  const { venue } = data;
  const offers = [...(venue.offers ?? []), ...(member?.offers ?? []).filter((o) => o.members_only)];
  const rw = venue.rewards;
  if (!offers.length && !rw) return null;
  return (
    <div className="kd-rewards">
      {member?.birthday && (
        <div className="kd-bday">
          <Cake aria-hidden />
          <div>
            <b>{member.name ? t("Happy birthday, {name}!", { name: member.name }) : t("Happy birthday!")}</b>
            {member.birthday_treat && <span>{t("Your treat: {treat}. Show this to your waiter.", { treat: member.birthday_treat })}</span>}
          </div>
        </div>
      )}
      {offers.map((o) => (
        <div key={o.id} className={`kd-offer${o.members_only ? " is-members" : ""}`}>
          <Sparkles aria-hidden />
          <div>
            <b>{o.title}</b>
            {(o.details || o.until) && (
              <span>
                {o.details}
                {o.until ? `${o.details ? " · " : ""}${t("until {time}", { time: o.until })}` : ""}
              </span>
            )}
          </div>
          {o.members_only && <em>{t("Members")}</em>}
        </div>
      ))}
      {rw && member && (
        <div className="kd-card-strip">
          <Gift aria-hidden />
          <div>
            <b>{member.visits > 0 ? (member.name ? t("Welcome back, {name}!", { name: member.name }) : t("Welcome back!")) : member.name ? t("Hi {name}, you're a member", { name: member.name }) : t("You're a member")}</b>
            <span>
              {t("{points} points", { points: member.points })} · {money(member.value, venue.currency)}
              {member.visits > 0 ? ` · ${t("visit {n}", { n: member.visits + 1 })}` : ""}
            </span>
          </div>
        </div>
      )}
      {rw && !member && (
        <button type="button" className="kd-card-strip is-join" onClick={onJoin}>
          <Gift aria-hidden />
          <div>
            <b>{t("Join rewards: {pct}% back on every visit", { pct: Math.round((rw.point_value / rw.earn_per) * 1000) / 10 })}</b>
            <span>{t("Free. No app or password. Your card stays on this phone.")}</span>
          </div>
        </button>
      )}
    </div>
  );
}

function JoinSheet({ data, token, onClose, onJoined }: { data: GuestView; token: string; onClose: () => void; onJoined: (card: string) => void }) {
  const t = useT();
  const { venue } = data;
  const rw = venue.rewards!;
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("kc-dine-name") || "";
    } catch {
      return "";
    }
  });
  const [phone, setPhone] = useState("");
  const [ok, setOk] = useState(false);
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [card, setCard] = useState<string | null>(null);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  if (card) {
    const link = cardUrl((venue.rid ?? venue.vid)!, card);
    return (
      <Sheet title={t("You're in!")} onClose={onClose}>
        <div className="kd-joined">
          <Gift aria-hidden />
          <p>{t("You'll earn points every time you pay here. Use them on any bill once you have {n}.", { n: rw.min_redeem })}</p>
          <p className="kd-mute">{t("Your card is saved on this phone. Send it to yourself so you don't lose it if you change phones.")}</p>
          <a className="kd-primary" href={`https://wa.me/?text=${encodeURIComponent(`${venue.name} rewards card: ${link}`)}`} target="_blank" rel="noreferrer">
            {t("Send my card to my WhatsApp")}
          </a>
          <button type="button" className="kd-ghost-btn kd-wide" onClick={onClose}>
            {t("Done")}
          </button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title={t("Join {venue} rewards", { venue: venue.name })} onClose={onClose}>
      <form
        className="kd-cart"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          try {
            const tok = await memberJoin(token, { name: name.trim(), phone: phone.trim(), offers_ok: ok, birth_month: month ? Number(month) : null, birth_day: day ? Number(day) : null });
            onJoined(tok);
            setCard(tok);
          } catch (e2) {
            setErr(e2 instanceof Error ? t(e2.message) : t("That didn't go through. Please try again or wave to a waiter."));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="kd-perk">
          {t("Every {spend} you spend earns 1 point. Each point is worth {value} off a future bill.", { spend: money(rw.earn_per, venue.currency), value: money(rw.point_value, venue.currency) })}
        </p>
        <label className="kd-label">
          {t("Your first name")} <span className="kd-mute">{t("(optional)")}</span>
          <input className="kd-input" maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="kd-label">
          {t("Phone number")} <span className="kd-mute">{t("(optional)")}</span>
          <input className="kd-input" inputMode="tel" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        {phone.trim() && (
          <label className="kd-check">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            {t("Send me offers from {venue} on WhatsApp or SMS", { venue: venue.name })}
          </label>
        )}
        <div className="kd-label">
          {t("Birthday, for a treat")} <span className="kd-mute">{t("(optional)")}</span>
          <div className="kd-row">
            <select className="kd-input" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("Month")}>
              <option value="">{t("Month")}</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select className="kd-input" value={day} onChange={(e) => setDay(e.target.value)} aria-label={t("Day")}>
              <option value="">{t("Day")}</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>
        {err && <p className="kd-err">{err}</p>}
        <button type="submit" className="kd-primary" disabled={busy || (!!month !== !!day)}>
          {busy ? t("Sending…") : t("Join for free")}
        </button>
        <p className="kd-mute kd-small">{t("No app or password. We never show your number to other guests.")}</p>
      </form>
    </Sheet>
  );
}

/** "Use my 240 points (−₦2,400)" on the bill. */
function UsePoints({ data, token, member, reload, reloadMember, flash, onJoin }: { data: GuestView; token: string; member: MemberCard | null; reload: () => Promise<void>; reloadMember: () => Promise<void>; flash: (m: string) => void; onJoin: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const { venue, visit } = data;
  const rw = venue.rewards;
  if (!rw || !visit || visit.payment === "paid") return null;
  const left = billSums(visit.total, visit.payments ?? []).left;
  if (left <= 0) return null;
  if (!member) {
    return (
      <button type="button" className="kd-linkbtn kd-join-link" onClick={onJoin}>
        <Gift aria-hidden /> {t("Join rewards and earn points on this bill")}
      </button>
    );
  }
  if (!member.linked_here) return <p className="kd-mute kd-small">{t("Another guest's rewards card is on this bill.")}</p>;
  if (member.points < rw.min_redeem) {
    if ((visit.points_used ?? 0) > 0) return null;
    return <p className="kd-mute kd-small">{t("{points} points. You can use them from {n}.", { points: member.points, n: rw.min_redeem })}</p>;
  }
  const usable = Math.min(member.points, Math.floor(left / rw.point_value));
  if (usable <= 0) return null;
  return (
    <button
      type="button"
      className="kd-usepoints"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const card = savedCard(venue.rid ?? venue.vid);
          if (!card) return;
          const r = await memberRedeem(token, card, usable);
          flash(t("{amount} taken off your bill", { amount: money(r.amount, venue.currency) }));
          await reload();
          await reloadMember();
        } catch (e) {
          flash(e instanceof Error ? t(e.message) : t("That didn't go through. Please try again or wave to a waiter."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Gift aria-hidden />
      <span>{t("Use {n} points", { n: usable })}</span>
      <b>−{money(usable * rw.point_value, venue.currency)}</b>
    </button>
  );
}

function Sheet({ title, children, onClose, onBack }: { title: string; children: ReactNode; onClose: () => void; onBack?: () => void }) {
  const t = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="kd-sheet-wrap" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="kd-sheet" onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack ? (
            <button type="button" className="kd-icon-btn" onClick={onBack} aria-label={t("Back")}>
              <ChevronLeft aria-hidden />
            </button>
          ) : (
            <span />
          )}
          <h2>{title}</h2>
          <button type="button" className="kd-icon-btn" onClick={onClose} aria-label={t("Close")}>
            <X aria-hidden />
          </button>
        </header>
        <div className="kd-sheet-body">{children}</div>
      </div>
    </div>
  );
}
