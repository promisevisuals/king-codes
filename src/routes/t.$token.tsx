/**
 * Guest page for King Codes Dine: what someone sees after scanning the QR code on their table.
 * Welcome → menu → cart → order. Then "Your table": live order status, the bill, call a waiter, pay.
 * No sign-in. The table's secret token in the address is the only key, and the server checks every price.
 */
import { createFileRoute } from "@tanstack/react-router";
import { BellRing, Check, ChevronLeft, Copy, CreditCard, Landmark, Minus, Plus, Receipt, ShoppingBag, Star, Upload, UtensilsCrossed, Wallet, X } from "lucide-react";
import { type CSSProperties, type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  const [data, setData] = useState<GuestView | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"menu" | "table">("menu");
  const [cat, setCat] = useState("");
  const [cart, setCart] = useState<Cart>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`kc-dine-cart-${token}`) || "{}") as Cart;
    } catch {
      return {};
    }
  });
  const [sheet, setSheet] = useState<"" | "cart" | "pay">("");
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await guestView(token);
      setData(d);
      setError("");
      document.title = `${d.venue.name} · ${d.table.name}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : "This table code isn't working.");
    }
  }, [token]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), 6000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    try {
      sessionStorage.setItem(`kc-dine-cart-${token}`, JSON.stringify(cart));
    } catch {
      /* private mode */
    }
  }, [cart, token]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2600);
  };

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const i of data?.items ?? []) if (!seen.includes(i.category)) seen.push(i.category);
    return seen;
  }, [data]);

  if (error && !data) {
    return (
      <main className="kd-page kd-center">
        <div className="kd-card kd-empty">
          <UtensilsCrossed aria-hidden />
          <h1>Table code not working</h1>
          <p>{error}</p>
          <p className="kd-mute">Please ask a member of staff for help.</p>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="kd-page kd-center">
        <div className="kd-loading" aria-label="Loading menu" />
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

  return (
    <main className="kd-page" style={accentStyle}>
      <header className="kd-hero" style={venue.cover_url ? { backgroundImage: `linear-gradient(180deg, rgba(10,8,14,.35), rgba(10,8,14,.88)), url(${venue.cover_url})` } : undefined}>
        <div className="kd-hero-top">
          {venue.logo_url ? <img src={venue.logo_url} alt="" className="kd-logo" /> : <span className="kd-logo kd-logo-letter">{venue.name.slice(0, 1)}</span>}
          <span className="kd-table-chip">{table.name}</span>
        </div>
        <h1>{venue.name}</h1>
        {venue.tagline && <p className="kd-tagline">{venue.tagline}</p>}
        {venue.welcome && <p className="kd-welcome">{venue.welcome}</p>}
        {!venue.accepting && <p className="kd-closed">Ordering from the table is paused right now. A waiter will take your order.</p>}
      </header>

      <nav className="kd-tabs" aria-label="Sections">
        <button type="button" className={view === "menu" ? "is-on" : ""} onClick={() => setView("menu")}>
          Menu
        </button>
        <button type="button" className={view === "table" ? "is-on" : ""} onClick={() => setView("table")}>
          Your table{visit ? ` · ${money(visit.total, cur)}` : ""}
          {activeOrders > 0 && <span className="kd-dot" aria-label={`${activeOrders} orders in progress`} />}
        </button>
      </nav>

      {view === "menu" ? (
        <section className="kd-menu">
          {categories.length > 1 && (
            <div className="kd-cats" role="tablist">
              <button type="button" className={!cat ? "is-on" : ""} onClick={() => setCat("")}>
                All
              </button>
              {categories.map((c) => (
                <button type="button" key={c} className={cat === c ? "is-on" : ""} onClick={() => setCat(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          {items.length === 0 && <p className="kd-mute kd-pad">The menu is being updated. Please ask a waiter.</p>}
          {(cat ? [cat] : categories).map((c) => (
            <div key={c} className="kd-cat-block">
              <h2>{c}</h2>
              <ul className="kd-items">
                {items
                  .filter((i) => i.category === c)
                  .map((i) => {
                    const qty = cart[i.id]?.qty ?? 0;
                    return (
                      <li key={i.id} className={`kd-item${i.available ? "" : " is-out"}`}>
                        {i.photo_url && <img src={i.photo_url} alt="" className="kd-item-photo" loading="lazy" />}
                        <div className="kd-item-text">
                          <strong>{i.name}</strong>
                          {i.description && <span>{i.description}</span>}
                          <b className="kd-price">
                            {money(i.price, cur)}
                            {i.available && i.left != null && i.left > 0 && <em className="kd-left-badge">Only {i.left} left</em>}
                          </b>
                        </div>
                        <div className="kd-item-act">
                          {!i.available ? (
                            <span className="kd-out">Sold out</span>
                          ) : qty === 0 ? (
                            <button type="button" className="kd-add" disabled={!venue.accepting} onClick={() => setQty(i.id, 1)} aria-label={`Add ${i.name}`}>
                              <Plus aria-hidden /> Add
                            </button>
                          ) : (
                            <div className="kd-stepper">
                              <button type="button" onClick={() => setQty(i.id, qty - 1)} aria-label={`One less ${i.name}`}>
                                <Minus aria-hidden />
                              </button>
                              <span aria-live="polite">{qty}</span>
                              <button type="button" disabled={i.left != null && qty >= i.left} onClick={() => setQty(i.id, qty + 1)} aria-label={`One more ${i.name}`}>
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
        <TableView data={data} token={token} reload={load} flash={flash} openPay={() => setSheet("pay")} goMenu={() => setView("menu")} />
      )}

      <div className="kd-actions">
        <CallButton token={token} kind="waiter" active={visit?.open_calls.includes("waiter") ?? false} reload={load} flash={flash} />
        {visit && visit.total > 0 && visit.payment !== "paid" && billSums(visit.total, visit.payments ?? []).left > 0 && (
          <button type="button" className="kd-ghost-btn" onClick={() => setSheet("pay")}>
            <Wallet aria-hidden /> Pay
          </button>
        )}
      </div>

      {count > 0 && view === "menu" && (
        <button type="button" className="kd-cartbar" onClick={() => setSheet("cart")}>
          <ShoppingBag aria-hidden />
          <span>
            View order · {count} item{count === 1 ? "" : "s"}
          </span>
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
            flash("Order sent to the staff");
            void load();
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
        Table ordering by <b>King Codes</b> · a PromiseVisuals app
      </footer>
    </main>
  );
}

function CallButton({ token, kind, active, reload, flash }: { token: string; kind: "waiter"; active: boolean; reload: () => Promise<void>; flash: (m: string) => void }) {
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
          flash("A waiter is on the way");
          await reload();
        } catch (e) {
          flash(e instanceof Error ? e.message : "Couldn't reach the staff. Please wave to a waiter.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <BellRing aria-hidden /> {active ? "Waiter is coming" : "Call a waiter"}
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
      await placeOrder(
        token,
        lines.map((l) => ({ id: l.item!.id, qty: l.qty, note: l.note.trim() || undefined })),
        { note: note.trim(), device: deviceId(), name: name.trim(), phone: phone.trim() },
      );
      onDone();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Your order didn't go through. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Your order" onClose={onClose}>
      <form onSubmit={send} className="kd-cart">
        <ul className="kd-lines">
          {lines.map((l) => (
            <li key={l.item!.id}>
              <div className="kd-line-top">
                <strong>{l.item!.name}</strong>
                <b>{money(l.item!.price * l.qty, venue.currency)}</b>
              </div>
              <div className="kd-line-bottom">
                <div className="kd-stepper kd-stepper-sm">
                  <button type="button" onClick={() => setQty(l.item!.id, l.qty - 1)} aria-label="One less">
                    <Minus aria-hidden />
                  </button>
                  <span>{l.qty}</span>
                  <button type="button" onClick={() => setQty(l.item!.id, l.qty + 1)} aria-label="One more">
                    <Plus aria-hidden />
                  </button>
                </div>
                <input
                  className="kd-input kd-input-sm"
                  placeholder="Note, e.g. no ice"
                  maxLength={120}
                  value={l.note}
                  onChange={(e) => setCart((c) => ({ ...c, [l.item!.id]: { ...c[l.item!.id]!, note: e.target.value } }))}
                />
              </div>
            </li>
          ))}
        </ul>
        <label className="kd-label">
          Anything else for the staff? <span className="kd-mute">(optional)</span>
          <textarea className="kd-input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {!visit && venue.ask_name && (
          <label className="kd-label">
            Your first name <span className="kd-mute">(optional)</span>
            <input className="kd-input" maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {!visit && venue.ask_phone && (
          <label className="kd-label">
            Phone number <span className="kd-mute">(optional)</span>
            <input className="kd-input" inputMode="tel" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        )}
        {err && <p className="kd-err">{err}</p>}
        <button type="submit" className="kd-primary" disabled={busy || lines.length === 0}>
          {busy ? "Sending…" : `Send order · ${money(total, venue.currency)}`}
        </button>
        <p className="kd-mute kd-small">You pay at the end. Your order goes straight to the staff.</p>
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
}: {
  data: GuestView;
  token: string;
  reload: () => Promise<void>;
  flash: (m: string) => void;
  openPay: () => void;
  goMenu: () => void;
}) {
  const { visit, venue } = data;
  if (!visit || visit.orders.length === 0) {
    return (
      <section className="kd-pad">
        <div className="kd-card kd-empty">
          <Receipt aria-hidden />
          <h2>No orders yet</h2>
          <p className="kd-mute">{venue.needs_open && !visit ? "Ask a waiter to open your table, then order from the menu." : "Choose from the menu and send your order. It will show here."}</p>
          <button type="button" className="kd-primary" onClick={goMenu}>
            See the menu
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
                <strong>Order {visit.orders.length - n}</strong>
                <span className="kd-mute">{new Date(o.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
              </header>
              {st.step >= 0 ? (
                <ol className="kd-steps" aria-label={st.label}>
                  {STEPS.map((s, i) => (
                    <li key={s} className={i <= st.step ? "is-done" : ""}>
                      <span>{i < st.step || o.status === "served" ? <Check aria-hidden /> : i + 1}</span>
                      {s}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="kd-err">{st.label}</p>
              )}
              <ul className="kd-order-lines">
                {o.items.map((l, i) => (
                  <li key={i} className={l.unavailable ? "is-gone" : ""}>
                    <span>
                      {l.qty} × {l.name}
                      {l.note ? <em> · {l.note}</em> : null}
                    </span>
                    <span>{l.unavailable ? "Finished" : money(l.price * l.qty, venue.currency)}</span>
                  </li>
                ))}
              </ul>
              {(o.status === "pending" || o.status === "accepted" || o.status === "preparing") &&
                Date.now() - new Date(o.created_at).getTime() > (venue.serve_min ?? 20) * 60000 && (
                  <ChaseButton token={token} asked={(visit.open_calls ?? []).includes("chase")} reload={reload} flash={flash} />
                )}
              {o.items.some((l) => l.unavailable) && (
                <p className="kd-sorry">
                  Sorry, {o.items.filter((l) => l.unavailable).map((l) => l.name).join(" and ")} {o.items.filter((l) => l.unavailable).length > 1 ? "have" : "has"} just run out. It has been taken off your bill. You can choose something else from the menu.
                </p>
              )}
            </article>
          );
        })}
      <div className="kd-card kd-bill">
        <div>
          <span>Bill so far</span>
          <strong>{money(visit.total, venue.currency)}</strong>
        </div>
        <BillParts data={data} token={token} reload={reload} />
        {(() => {
          const sums = billSums(visit.total, visit.payments ?? []);
          if (visit.payment === "paid" || (visit.total > 0 && sums.paid >= visit.total))
            return (
              <p className="kd-ok">
                <Check aria-hidden /> Paid. Thank you!
              </p>
            );
          if (!(visit.payments ?? []).length && visit.payment === "receipt_uploaded") return <p className="kd-mute">Receipt sent. The staff are checking your transfer.</p>;
          if (!(visit.payments ?? []).length && visit.payment === "pos_requested") return <p className="kd-mute">A waiter is on the way for payment.</p>;
          if (sums.left <= 0) return <p className="kd-mute">The whole bill is being paid. The staff will confirm.</p>;
          return (
            <>
              {(sums.paid > 0 || sums.waiting > 0) && (
                <p className="kd-left">
                  Still to pay <b>{money(sums.left, venue.currency)}</b>
                </p>
              )}
              <button type="button" className="kd-primary" onClick={openPay}>
                <Wallet aria-hidden /> {(visit.payments ?? []).length ? "Pay your part" : "Ready to pay"}
              </button>
              {!(visit.payments ?? []).length && <p className="kd-mute kd-center-text">Sharing the bill? You can split it on the next screen.</p>}
            </>
          );
        })()}
      </div>
      {(visit.payment === "paid" || visit.payment === "receipt_uploaded" || (visit.payments ?? []).some((p) => p.status !== "requested")) && !visit.rated && <RateCard token={token} visitId={visit.id} reload={reload} flash={flash} />}
    </section>
  );
}

/** Shown when an order is taking longer than the venue's target. Sends a "where is my order?" alert to staff. */
function ChaseButton({ token, asked, reload, flash }: { token: string; asked: boolean; reload: () => Promise<void>; flash: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (asked) return <p className="kd-chase is-sent">We've reminded the staff about your order.</p>;
  return (
    <div className="kd-chase">
      <span>Taking longer than usual?</span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await guestCall(token, "chase");
            flash("We've reminded the staff about your order");
            await reload();
          } catch (e) {
            flash(e instanceof Error ? e.message : "Please wave to a waiter.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Remind the staff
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
      .flatMap((o) => o.items.map((l, i) => ({ o: o.id, i, name: l.name, price: l.price, free: l.unavailable ? 0 : l.qty - (taken.get(`${o.id}:${i}`) ?? 0) })))
      .filter((u) => u.free > 0);
  }, [visit, parts]);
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
      flash(method === "pos" ? "A waiter is bringing the POS machine" : method === "cash" ? "A waiter is coming for your payment" : "Receipt sent. The staff will confirm it.");
      await reload();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't go through. Please try again or wave to a waiter.");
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
      setErr("The receipt didn't upload. Please try again.");
    }
  };

  const title = step === "how-much" ? "How much are you paying?" : step === "how" ? `How will you pay ${money(amount, venue.currency)}?` : "Pay by transfer";
  return (
    <Sheet title={title} onClose={onClose} onBack={step === "how" ? () => setStep("how-much") : step === "transfer" ? () => setStep("how") : undefined}>
      <div className="kd-paysum">
        <span>
          Bill <b>{money(visit.total, venue.currency)}</b>
        </span>
        {sums.paid > 0 && (
          <span className="is-paid">
            Paid <b>{money(sums.paid, venue.currency)}</b>
          </span>
        )}
        {sums.waiting > 0 && (
          <span>
            Being paid <b>{money(sums.waiting, venue.currency)}</b>
          </span>
        )}
        <span className="is-left">
          Left <b>{money(sums.left, venue.currency)}</b>
        </span>
      </div>

      {step === "how-much" && (
        <>
          <div className="kd-splits" role="radiogroup" aria-label="How much are you paying?">
            <SplitOption on={split === "full"} onPick={() => setSplit("full")} title={sums.paid + sums.waiting > 0 ? "Everything that's left" : "The whole bill"} note={money(sums.left, venue.currency)} />
            <SplitOption on={split === "even"} onPick={() => setSplit("even")} title="Split equally" note="Everyone pays the same">
              {split === "even" && (
                <div className="kd-people">
                  <span>Number of people</span>
                  <div className="kd-stepper">
                    <button type="button" aria-label="Fewer people" onClick={() => setPeople((n) => Math.max(2, n - 1))}>
                      <Minus aria-hidden />
                    </button>
                    <b aria-live="polite">{people}</b>
                    <button type="button" aria-label="More people" onClick={() => setPeople((n) => Math.min(30, n + 1))}>
                      <Plus aria-hidden />
                    </button>
                  </div>
                  <p>
                    Each person pays <b>{money(share, venue.currency)}</b>
                    {share > sums.left ? ` (only ${money(sums.left, venue.currency)} is left)` : ""}
                  </p>
                </div>
              )}
            </SplitOption>
            <SplitOption on={split === "items"} onPick={() => setSplit("items")} title="Only what I had" note="Choose your items">
              {split === "items" &&
                (units.length === 0 ? (
                  <p className="kd-mute">Every item is already being paid for.</p>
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
                              {u.free > 1 ? ` · ${u.free} left to pay` : ""}
                            </small>
                          </span>
                          <div className="kd-stepper is-small">
                            <button type="button" aria-label={`One less ${u.name}`} disabled={!n} onClick={() => setPick((p) => ({ ...p, [k]: Math.max(0, n - 1) }))}>
                              <Minus aria-hidden />
                            </button>
                            <b>{n}</b>
                            <button type="button" aria-label={`One more ${u.name}`} disabled={n >= u.free} onClick={() => setPick((p) => ({ ...p, [k]: Math.min(u.free, n + 1) }))}>
                              <Plus aria-hidden />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ))}
            </SplitOption>
            <SplitOption on={split === "amount"} onPick={() => setSplit("amount")} title="A different amount" note="Type how much">
              {split === "amount" && (
                <label className="kd-amount">
                  <span>{venue.currency}</span>
                  <input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="0" aria-label="Amount you are paying" autoFocus />
                </label>
              )}
            </SplitOption>
          </div>
          <label className="kd-field">
            <span>Your name (optional)</span>
            <input value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={40} placeholder="So the staff know whose payment it is" />
          </label>
          <button type="button" className="kd-primary" disabled={!canGo} onClick={() => setStep("how")}>
            Pay {canGo ? money(amount, venue.currency) : ""}
          </button>
        </>
      )}

      {step === "how" && (
        <div className="kd-paylist">
          <button type="button" className="kd-payopt" disabled={busy} onClick={() => void pay("pos")}>
            <CreditCard aria-hidden />
            <span>
              <b>Card (POS)</b>A waiter brings the POS machine to you
            </span>
          </button>
          {venue.bank && (
            <button type="button" className="kd-payopt" onClick={() => setStep("transfer")}>
              <Landmark aria-hidden />
              <span>
                <b>Bank transfer</b>Copy the account, pay in your bank app, upload the receipt
              </span>
            </button>
          )}
          <button type="button" className="kd-payopt" disabled={busy} onClick={() => void pay("cash")}>
            <Wallet aria-hidden />
            <span>
              <b>Cash</b>A waiter comes to collect it
            </span>
          </button>
        </div>
      )}

      {step === "transfer" && (
        <div className="kd-transfer">
          <dl>
            {venue.bank?.bank && (
              <>
                <dt>Bank</dt>
                <dd>{venue.bank.bank}</dd>
              </>
            )}
            {venue.bank?.name && (
              <>
                <dt>Account name</dt>
                <dd>{venue.bank.name}</dd>
              </>
            )}
            <dt>Account number</dt>
            <dd className="kd-acct">{venue.bank?.number}</dd>
          </dl>
          <button type="button" className="kd-ghost-btn kd-wide" onClick={() => void navigator.clipboard?.writeText(venue.bank?.number ?? "").then(() => setCopied(true))}>
            <Copy aria-hidden /> {copied ? "Copied" : "Copy account number"}
          </button>
          <ol className="kd-howto">
            <li>
              Open your bank app and send <b>{money(amount, venue.currency)}</b>.
            </li>
            <li>Take a screenshot or download the receipt.</li>
            <li>Upload it here. The staff will check it and confirm.</li>
          </ol>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void sendReceipt(e.target.files?.[0])} />
          <button type="button" className="kd-primary" disabled={busy} onClick={() => file.current?.click()}>
            <Upload aria-hidden /> {busy ? "Uploading…" : "Upload receipt"}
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
  const mine = myParts(token);
  const parts = visit?.payments ?? [];
  if (!visit || parts.length === 0) return null;
  const STATUS: Record<string, string> = { requested: "Waiting for the waiter", receipt: "Checking the transfer", paid: "Paid" };
  const METHOD: Record<string, string> = { pos: "Card", cash: "Cash", transfer: "Transfer" };
  return (
    <ul className="kd-parts">
      {parts.map((p) => (
        <li key={p.id} className={`is-${p.status}`}>
          <div>
            <b>{money(p.amount, venue.currency)}</b>
            <span>
              {mine.includes(p.id) ? "You" : p.payer || "Someone"} · {METHOD[p.method]}
              {p.label ? ` · ${p.label}` : ""}
            </span>
          </div>
          <span className="kd-partstatus">
            {p.status === "paid" && <Check aria-hidden />}
            {STATUS[p.status]}
          </span>
          {mine.includes(p.id) && p.status === "requested" && (
            <button type="button" className="kd-linkbtn" onClick={() => void guestCancelPayment(token, p.id).then(reload)}>
              Cancel
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function RateCard({ token, visitId, reload, flash }: { token: string; visitId: string; reload: () => Promise<void>; flash: (m: string) => void }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="kd-card kd-rate">
      <h2>How was the service?</h2>
      <div className="kd-stars" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= stars ? "is-on" : ""} onClick={() => setStars(n)}>
            <Star aria-hidden />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <>
          <textarea className="kd-input" rows={2} maxLength={600} placeholder="Tell us more (optional)" value={text} onChange={(e) => setText(e.target.value)} />
          <button
            type="button"
            className="kd-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await rateVisit(token, visitId, stars, text);
                flash("Thank you for your feedback");
                await reload();
              } catch {
                flash("Couldn't send your rating");
              } finally {
                setBusy(false);
              }
            }}
          >
            Send
          </button>
        </>
      )}
    </div>
  );
}

function Sheet({ title, children, onClose, onBack }: { title: string; children: ReactNode; onClose: () => void; onBack?: () => void }) {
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
            <button type="button" className="kd-icon-btn" onClick={onBack} aria-label="Back">
              <ChevronLeft aria-hidden />
            </button>
          ) : (
            <span />
          )}
          <h2>{title}</h2>
          <button type="button" className="kd-icon-btn" onClick={onClose} aria-label="Close">
            <X aria-hidden />
          </button>
        </header>
        <div className="kd-sheet-body">{children}</div>
      </div>
    </div>
  );
}
