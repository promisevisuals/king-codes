/**
 * King Codes Dine dashboard: the restaurant's side of table ordering.
 * Live (orders, waiter calls, bills) · Menu · Tables & QR · Settings · Sales & reviews.
 * The live board refreshes every few seconds, plays this device's chosen sound for anything new,
 * and reminds staff about orders that pass the venue's target times.
 */
import { usePlayApp } from "@/lib/playstore";
import { createFileRoute, Link } from "@tanstack/react-router";
import clsx from "clsx";
import { AlarmClock, Building2, Crown, Lock, Cake, Store, Camera, Gift, Search, Sparkles, ClipboardList, Languages, History, PackagePlus, Smartphone, Users, BellRing, Check, ChefHat, Copy, CreditCard, Eye, Monitor, Printer, RefreshCw, Wine, Receipt, Settings2, Star, Trash2, UtensilsCrossed, Volume2, VolumeX, X } from "lucide-react";
import { toDataURL } from "qrcode";
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Dialog, Empty, Field, Input, Notice, PageHeader, Panel, Segmented, Select, Stat, Textarea, Toggle } from "@/components/ui";
import { listOrganisations, type KCOrganisation } from "@/lib/api/business";
import {
  addTables,
  closeVisit,
  deleteItem,
  deleteTable,
  type DineCall,
  type DineItem,
  type DineOrder,
  type DineTable,
  type DineVenue,
  type DineVisit,
  finishCall,
  getPaymentReceipt,
  getReceipt,
  billSums,
  listPayments,
  type PayMethod,
  type PayPart,
  staffPayment,
  getVenue,
  listItems,
  listTables,
  listWaiters,
  liveBoard,
  markLineFinished,
  markPaid,
  money,
  openTable,
  type OrderStatus,
  recentReviews,
  removeWaiter,
  resetStationKey,
  resetWaiterKey,
  resetTableCode,
  saveItem,
  saveVenue,
  setOrderStatus,
  type StockMove,
  stockMoves,
  stockSet,
  type Station,
  stationUrl,
  type StaffWaiter,
  waiterUrl,
  tableUrl,
  updateTable,
  createDineVenueOrg,
  type DineFeature,
  type DinePlan,
  type DinePricing,
  type EffectivePlan,
  effectivePlan,
  getPricing,
  myPlanRequests,
  PLAN_NAMES,
  planHas,
  planNeeded,
  type PlanRequest,
  planQuote,
  type Quote,
  requestPlan,
  addManager,
  type BranchManager,
  type BranchOverview,
  type Brand,
  branchesOverview,
  copyMenu,
  createBrand,
  listBrands,
  listManagers,
  myVenues,
  type MyVenue,
  removeManager,
  setVenueBrand,
  updateBrand,
  addOwnerDevice,
  dayWindow,
  listOwnerDevices,
  type OwnerDevice,
  pushPublicKey,
  removeOwnerDevice,
  reportData,
  sendTestSummary,
  adjustPoints,
  deleteOffer,
  listMembers,
  listOffers,
  type Member,
  type Offer,
  refundPoints,
  saveOffer,
  staffDiscount,
  uploadMenuPhoto,
} from "@/lib/api/dine";
import { useApp } from "@/lib/app-state";
import { type BoardTheme, type DevicePrefs, loadPrefs, playSound, savePrefs, SOUNDS, type SoundId } from "@/lib/dine-device";

export const Route = createFileRoute("/app/dine")({ component: DinePage });

const ALL = "__all";

/** The open branch's plan, and a way to open "Choose a plan" from anywhere on the page. */
const PlanCtx = createContext<{ plan: EffectivePlan | null; openPlans: () => void; isOwner: boolean }>({ plan: null, openPlans: () => undefined, isOwner: true });
const usePlan = () => useContext(PlanCtx);
type Tab = "live" | "menu" | "stock" | "rewards" | "tables" | "settings" | "report" | "branches";
const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

function DinePage() {
  const { session, ready } = useApp();
  const [orgs, setOrgs] = useState<KCOrganisation[] | null>(null);
  const [orgId, setOrgId] = useState("");
  const [venue, setVenue] = useState<DineVenue | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>(() => {
    const t = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null;
    return (["live", "menu", "stock", "rewards", "tables", "settings", "report", "branches"] as const).includes(t as Tab) ? (t as Tab) : "live";
  });
  // Branches this person runs: their own (owner) and any where the owner added them as manager.
  const [managed, setManaged] = useState<MyVenue[] | null>(null);
  useEffect(() => {
    if (session) myVenues().then(setManaged).catch(() => setManaged([]));
  }, [session]);
  const isManagerOnly = !!managed?.length && managed.every((m) => m.role === "manager");
  // Table ordering has its own plans with a free trial, so anyone signed in can start.
  const allowed = !!session;
  const [plan, setPlan] = useState<EffectivePlan | null>(null);
  const [pricing, setPricing] = useState<DinePricing | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  useEffect(() => {
    void getPricing().then(setPricing).catch(() => undefined);
  }, []);
  const role = managed?.find((m) => m.org_id === orgId)?.role ?? "owner";

  const loadOrgs = useCallback(async () => {
    const own = isManagerOnly ? [] : await listOrganisations().catch(() => [] as KCOrganisation[]);
    const extra = (managed ?? []).filter((m) => m.role === "manager" && !own.some((o) => o.id === m.org_id)).map((m) => ({ id: m.org_id, name: m.name }) as KCOrganisation);
    const list = [...own, ...extra];
    setOrgs(list);
    const want = typeof window !== "undefined" ? localStorage.getItem("kc-dine-branch") : null;
    setOrgId((c) => (c && (c === ALL || list.some((o) => o.id === c)) ? c : want && (want === ALL ? list.length > 1 : list.some((o) => o.id === want)) ? want : list[0]?.id || ""));
  }, [managed, isManagerOnly]);
  useEffect(() => {
    if (session && allowed && managed) void loadOrgs();
  }, [session, allowed, managed, loadOrgs]);
  useEffect(() => {
    if (!orgId || orgId === ALL) return setVenue(undefined);
    setVenue(undefined);
    try {
      localStorage.setItem("kc-dine-branch", orgId);
    } catch {
      /* private mode */
    }
    getVenue(orgId).then(setVenue).catch(() => setVenue(null));
    setPlan(null);
    effectivePlan(orgId).then(setPlan).catch(() => setPlan(null));
  }, [orgId]);

  if (ready && !session) {
    return (
      <div>
        <PageHeader title="Table ordering" description="Guests scan the code on their table, order, call a waiter and pay. You see it all live." />
        <Empty icon={<UtensilsCrossed className="size-6" />} title="Sign in to set up table ordering" action={<Link to="/app/account"><Button variant="primary">Sign in</Button></Link>}>
          Your menu, tables and orders are stored securely in your account.
        </Empty>
      </div>
    );
  }
  return (
    <PlanCtx.Provider value={{ plan, openPlans: () => setPlansOpen(true), isOwner: role === "owner" }}>
    <div>
      <PageHeader
        title={orgId === ALL ? "All branches" : venue?.display_name || "Table ordering"}
        description="Guests scan the code on their table to order, call a waiter and pay. Everything arrives here."
        action={
          orgs && orgs.length > 1 ? (
            <Select aria-label="Branch" value={orgId} onChange={(e) => setOrgId(e.target.value)} className="w-60">
              <option value={ALL}>All branches</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {managed?.find((m) => m.org_id === o.id)?.role === "manager" ? " (manager)" : ""}
                </option>
              ))}
            </Select>
          ) : null
        }
      />
      {orgs && orgs.length === 0 ? (
        <CreateVenue
          onCreated={async (id) => {
            await loadOrgs();
            setOrgId(id);
            setTab("settings");
          }}
        />
      ) : orgId === ALL ? (
        <AllBranches onOpen={(id) => { setOrgId(id); setTab("live"); }} />
      ) : !orgId || venue === undefined ? (
        <p className="text-mute">Loading…</p>
      ) : venue === null ? (
        <Panel title="Set up table ordering for this venue" description="Start with the name guests will see. You can change everything later.">
          <SettingsForm orgId={orgId} venue={null} defaultName={orgs?.find((o) => o.id === orgId)?.name || ""} onSaved={setVenue} />
        </Panel>
      ) : (
        <>
          <PlanBanner plan={plan} venue={venue} pricing={pricing} isOwner={role === "owner"} onOpen={() => setPlansOpen(true)} />
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "live", label: "Live" },
              { value: "menu", label: "Menu" },
              { value: "stock", label: "Stock" },
              { value: "rewards", label: "Rewards" },
              { value: "tables", label: "Tables, staff & screens" },
              { value: "report", label: "Reports" },
              { value: "settings", label: "Settings" },
              ...(role === "owner" ? [{ value: "branches" as Tab, label: "Branches" }] : []),
            ]}
          />
          <div className="mt-5">
            {tab === "live" && <LiveBoard orgId={orgId} venue={venue} />}
            {tab === "menu" && <MenuEditor orgId={orgId} venue={venue} />}
            {tab === "stock" && (planHas(plan, "stock") ? <StockPage orgId={orgId} venue={venue} /> : <Locked feature="stock" />)}
            {tab === "branches" && role === "owner" && !planHas(plan, "branches") && <Locked feature="branches" />}
            {tab === "branches" && role === "owner" && planHas(plan, "branches") && (
              <BranchesPage
                orgId={orgId}
                orgs={orgs ?? []}
                onChanged={async () => {
                  setManaged(await myVenues().catch(() => []));
                }}
                onOpen={(id) => setOrgId(id)}
              />
            )}
            {tab === "rewards" && (planHas(plan, "rewards") ? <RewardsPage orgId={orgId} venue={venue} onSaved={setVenue} /> : <Locked feature="rewards" />)}
            {tab === "tables" && (
              <div className="grid gap-5">
                <TablesEditor orgId={orgId} venue={venue} />
                <WaiterPhones orgId={orgId} venue={venue} onChanged={setVenue} />
                {planHas(plan, "stations") ? <StationLinks orgId={orgId} venue={venue} onChanged={setVenue} /> : <Locked feature="stations" />}
              </div>
            )}
            {tab === "report" && (planHas(plan, "reports") ? <Report orgId={orgId} venue={venue} /> : <Locked feature="reports" />)}
            {tab === "settings" && (
              <Panel title="Venue settings">
                <SettingsForm orgId={orgId} venue={venue} defaultName={venue.display_name} onSaved={setVenue} ownerOnlyLocked={role !== "owner"} />
              </Panel>
            )}
          </div>
        </>
      )}
      {plansOpen && orgId && orgId !== ALL && pricing && (
        <PlanDialog orgId={orgId} venueName={venue?.display_name ?? ""} current={plan} pricing={pricing} isOwner={role === "owner"} onClose={() => setPlansOpen(false)} />
      )}
    </div>
    </PlanCtx.Provider>
  );
}

const FEATURE_TEXT: Record<DineFeature, { title: string; body: string }> = {
  ordering: { title: "Table ordering", body: "Guests order from their table." },
  stations: { title: "Kitchen and bar screens", body: "Food goes to the kitchen screen, drinks to the bar, with timers and Ready buttons." },
  stock: { title: "Stock counts", body: "Orders take from stock, items sell out by themselves, and shelf counts show what's missing." },
  rewards: { title: "Rewards and offers", body: "Points for returning guests, birthday treats and happy-hour offers on the menu." },
  reports: { title: "Reports and daily summary", body: "Sales by payment, busiest hours, best sellers, waiter speed and the end-of-day summary on your phone." },
  photos: { title: "Menu photos", body: "Photos of each dish and drink." },
  waiters_unlimited: { title: "More waiter phones", body: "As many waiter phones as you need." },
  branches: { title: "Branches", body: "All branches on one screen, branch managers, shared rewards and copying menus." },
};

function Locked({ feature }: { feature: DineFeature }) {
  const { openPlans, isOwner } = usePlan();
  const play = usePlayApp();
  const t = FEATURE_TEXT[feature];
  const need = planNeeded(feature);
  return (
    <Panel title={t.title}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-12 place-items-center rounded-2xl bg-gold-soft">
          <Lock className="size-5 text-gold-deep" />
        </div>
        <div className="min-w-56 flex-1">
          <p>{t.body}</p>
          <p className="text-sm text-mute">Included in the {PLAN_NAMES[need]} plan{need === "standard" ? " and Premium" : ""}.</p>
        </div>
        {play ? null : isOwner ? (
          <Button variant="gold" onClick={openPlans}>
            <Crown className="size-4" /> See plans
          </Button>
        ) : (
          <span className="text-sm text-mute">Ask the owner to upgrade.</span>
        )}
      </div>
    </Panel>
  );
}

function PlanBanner({ plan, venue, pricing, isOwner, onOpen }: { plan: EffectivePlan | null; venue: DineVenue; pricing: DinePricing | null; isOwner: boolean; onOpen: () => void }) {
  // Google Play app: plan status only, no prices or payment steps (Google Play rules).
  const play = usePlayApp();
  if (!plan) return null;
  const until = venue.plan_until ? new Date(venue.plan_until) : null;
  const days = until ? Math.ceil((until.getTime() - Date.now()) / 86400000) : null;
  const dateText = until ? until.toLocaleDateString([], { day: "numeric", month: "short", year: until.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined }) : "";
  const action = isOwner && !play ? (
    <Button size="sm" variant={plan === "expired" ? "danger" : "gold"} onClick={onOpen}>
      <Crown className="size-4" /> {plan === "trial" ? "Choose a plan" : plan === "expired" ? "Renew now" : "Plan and payments"}
    </Button>
  ) : null;
  if (plan === "expired") {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-danger-soft p-4">
        <Lock className="size-5 text-danger" />
        <p className="flex-1">
          <b>Table ordering is paused.</b> Guests can still see the menu but can't order, call or pay from the table. {play ? "Nothing has been deleted." : isOwner ? "Renew to switch it back on. Nothing has been deleted." : "Ask the owner to renew."}
        </p>
        {action}
      </div>
    );
  }
  if (plan === "trial") {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-gold-soft p-4">
        <Crown className="size-5 text-gold-deep" />
        <p className="flex-1">
          <b>Free trial{days != null ? `: ${days <= 0 ? "ends today" : `${days} day${days === 1 ? "" : "s"} left`}` : ""}.</b> Everything is unlocked.{play ? "" : ` Plans start at ${money(pricing?.starter ?? 15000, venue.currency)} a month, with no commission on orders.`}
        </p>
        {action}
      </div>
    );
  }
  if (days != null && days <= 7) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-warn-soft p-4">
        <Crown className="size-5 text-gold-deep" />
        <p className="flex-1">
          <b>{PLAN_NAMES[plan]} plan {days <= 0 ? "ended" : `ends in ${days} day${days === 1 ? "" : "s"}`}</b> ({dateText}). {days <= 0 ? `You have ${pricing?.grace_days ?? 3} extra days before ordering pauses.` : play ? "" : "Renew to keep table ordering running."}
        </p>
        {action}
      </div>
    );
  }
  return (
    <div className="mb-4 flex flex-wrap items-center justify-end gap-3 text-sm text-mute">
      <span>
        <Crown className="mr-1 inline size-4 text-gold-deep" />
        {PLAN_NAMES[plan]} plan{until ? ` · paid until ${dateText}` : ""}
      </span>
      {isOwner && !play && (
        <button type="button" className="font-semibold text-ink underline" onClick={onOpen}>
          Plan and payments
        </button>
      )}
    </div>
  );
}

const PLAN_FEATURES: Record<"starter" | "standard" | "premium", string[]> = {
  starter: ["Up to 10 tables", "QR ordering, waiter calls and live screen", "Card, cash and transfer payments", "Bill splitting", "Hausa and Pidgin menus", "3 waiter phones"],
  standard: ["Up to 30 tables", "Everything in Starter", "Kitchen and bar screens", "Unlimited waiter phones", "Stock counts and missing-stock report", "Rewards, offers and menu photos", "Reports and end-of-day summary"],
  premium: ["Unlimited tables", "Everything in Standard", "All branches on one screen", "Branch managers", "Shared rewards and copying menus", "Extra branches at a lower price"],
};

function PlanDialog({ orgId, venueName, current, pricing, isOwner, onClose }: { orgId: string; venueName: string; current: EffectivePlan | null; pricing: DinePricing; isOwner: boolean; onClose: () => void }) {
  const { prices } = useApp();
  const [pick, setPick] = useState<"starter" | "standard" | "premium">(current === "starter" || current === "premium" ? current : "standard");
  const [months, setMonths] = useState(1);
  const [setup, setSetup] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [sent, setSent] = useState<(Quote & { reference: string }) | null>(null);
  const [history, setHistory] = useState<PlanRequest[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    myPlanRequests(orgId).then(setHistory).catch(() => setHistory([]));
  }, [orgId, sent]);
  useEffect(() => {
    setQuote(null);
    planQuote(orgId, pick, months, setup).then(setQuote).catch(() => setQuote(null));
  }, [orgId, pick, months, setup]);
  const bankReady = !!(prices.bank_name && prices.account_number);
  const monthly = (p: "starter" | "standard" | "premium") => pricing[p];
  const pending = history.filter((h) => h.status === "pending");

  return (
    <Dialog open onClose={onClose} title={sent ? "Almost done" : `Plans for ${venueName}`} wide>
      {sent ? (
        <div className="grid gap-4">
          <p>
            Send <b>{money(sent.total)}</b> to the account below. Put <b className="rounded bg-gold-soft px-1.5 font-mono">{sent.reference}</b> in the transfer description so we can match it.
          </p>
          <dl className="grid gap-1 rounded-xl bg-sunk p-4">
            <div className="flex justify-between gap-3">
              <dt className="text-mute">Bank</dt>
              <dd className="font-semibold">{prices.bank_name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-mute">Account name</dt>
              <dd className="font-semibold">{prices.account_name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-mute">Account number</dt>
              <dd className="font-mono text-lg font-semibold">{prices.account_number}</dd>
            </div>
          </dl>
          <Button onClick={() => void navigator.clipboard?.writeText(prices.account_number ?? "").then(() => toast.success("Account number copied"))}>
            <Copy className="size-4" /> Copy account number
          </Button>
          <Notice tone="ok">Your plan starts as soon as King Codes confirms the money arrived, usually the same day. Table ordering keeps working while you wait.</Notice>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <div className="grid gap-5">
          {current && (
            <p className="text-sm text-mute">
              Current plan: <b className="text-ink">{PLAN_NAMES[current]}</b>. No commission on orders, ever. Prices are per branch.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Plan">
            {(["starter", "standard", "premium"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={pick === p}
                onClick={() => setPick(p)}
                className={clsx("relative grid content-start gap-2 rounded-2xl border p-4 text-left", pick === p ? "border-gold ring-2 ring-gold" : "border-line")}
              >
                {p === "standard" && <span className="absolute -top-2.5 right-3 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-paper">Most venues</span>}
                <b className="font-display text-xl">{PLAN_NAMES[p]}</b>
                <span>
                  <b className="text-2xl">{money(monthly(p))}</b>
                  <span className="text-sm text-mute"> / month</span>
                </span>
                <ul className="grid gap-1 text-sm">
                  {PLAN_FEATURES[p].map((f) => (
                    <li key={f} className="flex gap-1.5">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />
                      {f}
                    </li>
                  ))}
                </ul>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Pay for">
              <Segmented<string>
                value={String(months)}
                onChange={(v) => setMonths(Number(v))}
                options={[
                  { value: "1", label: "1 month" },
                  { value: "3", label: "3 months" },
                  { value: "6", label: "6 months" },
                  { value: "12", label: `1 year (${12 - pricing.yearly_months_paid} free)` },
                ]}
              />
            </Field>
            <Toggle
              checked={setup || months === 12}
              onChange={setSetup}
              label={`Set it up for me (${months === 12 ? "free with a year" : money(pricing.setup_fee)})`}
              description="We enter your menu, print and laminate your table cards and train your staff."
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sunk p-4">
            <div>
              <span className="text-sm text-mute">Total</span>
              <b className="block font-display text-3xl">{quote ? money(quote.total) : "…"}</b>
              {quote && (
                <span className="text-xs text-mute">
                  {money(quote.monthly)} × {quote.paid_months} month{quote.paid_months === 1 ? "" : "s"}
                  {quote.months === 12 ? " (12 months of use)" : ""}
                  {quote.setup ? ` + ${money(quote.setup)} setup` : ""}
                  {quote.extra_branch ? " · extra-branch price" : ""}
                </span>
              )}
            </div>
            {isOwner ? (
              bankReady ? (
                <Button
                  variant="gold"
                  busy={busy}
                  disabled={!quote}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setSent(await requestPlan(orgId, pick, months, setup || months === 12));
                    } catch (e) {
                      toast.error(errText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Continue to payment
                </Button>
              ) : (
                <span className="max-w-xs text-sm text-mute">Payment details aren't set up yet. Contact King Codes to start your plan.</span>
              )
            ) : (
              <span className="text-sm text-mute">Only the owner can pay for a plan.</span>
            )}
          </div>
          {history.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">Your payments</h3>
              <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <span>
                      {PLAN_NAMES[h.plan]} · {h.months} month{h.months === 1 ? "" : "s"} · {money(h.amount)} · <span className="font-mono">{h.reference}</span>
                    </span>
                    <span className={clsx("font-semibold", h.status === "approved" ? "text-ok" : h.status === "rejected" ? "text-danger" : "text-gold-deep")}>
                      {h.status === "approved" ? "Confirmed" : h.status === "rejected" ? `Not confirmed${h.admin_note ? `: ${h.admin_note}` : ""}` : "Waiting for confirmation"}
                    </span>
                  </li>
                ))}
              </ul>
              {pending.length > 0 && <p className="mt-2 text-xs text-mute">We check transfers every day. Questions? Use Help in your King Codes account.</p>}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function CreateVenue({ onCreated, title }: { onCreated: (id: string) => Promise<void>; title?: string }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Panel
      title={title ?? "Add your venue"}
      description={title ? "Another location. It gets its own tables, staff, stock and bank details, and its own 14-day free trial." : "The restaurant, lounge, bar or hotel this is for. You get 14 days free with everything unlocked."}
    >
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            const org = await createDineVenueOrg(name.trim());
            await onCreated(org.id);
          } catch (err) {
            toast.error(errText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Venue name" className="min-w-64 flex-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Royal Lounge" />
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          Add venue
        </Button>
      </form>
    </Panel>
  );
}

/* ───────── Live board ───────── */

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  pending: { to: "accepted", label: "Accept" },
  accepted: { to: "preparing", label: "Preparing" },
  preparing: { to: "served", label: "Served" },
};
const STATUS_LABEL: Record<OrderStatus, string> = { pending: "New", accepted: "Accepted", preparing: "Preparing", served: "Served", rejected: "Rejected" };
const CALL_LABEL: Record<DineCall["kind"], string> = { waiter: "is calling a waiter", pos: "wants to pay by card (bring the POS)", cash: "wants to pay cash", receipt: "uploaded a transfer receipt", chase: "is asking about their order (taking long)" };
const PAY_LABEL: Record<DineVisit["payment"], string> = { unpaid: "Not paid", pos_requested: "Waiting for POS or cash", receipt_uploaded: "Receipt to check", paid: "Paid" };

function LiveBoard({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const [tables, setTables] = useState<DineTable[]>([]);
  const [stationOf, setStationOf] = useState<Record<string, Station>>({});
  const [lowItems, setLowItems] = useState<DineItem[]>([]);
  const [board, setBoard] = useState<{ visits: DineVisit[]; orders: DineOrder[]; calls: DineCall[] } | null>(null);
  const [prefs, setPrefsState] = useState<DevicePrefs>(loadPrefs);
  const prefsRef = useRef(prefs);
  const setPrefs = (p: DevicePrefs) => {
    prefsRef.current = p;
    setPrefsState(p);
    savePrefs(p);
  };
  const [showDevice, setShowDevice] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const cur = venue.currency;

  const refresh = useCallback(async () => {
    try {
      const b = await liveBoard(orgId);
      const keys = [
        ...b.orders.filter((o) => o.status === "pending").map((o) => "o" + o.id),
        ...b.calls.map((c) => "c" + c.id),
        // a kitchen or bar marking its part ready also alerts the waiters
        ...b.orders.flatMap((o) => Object.keys(o.station_done ?? {}).map((st) => `r${o.id}${st}`)),
      ];
      if (seen.current && keys.some((k) => !seen.current!.has(k))) playSound(prefsRef.current);
      seen.current = new Set(keys);
      setBoard(b);
    } catch {
      /* keep the last board; try again on the next tick */
    }
  }, [orgId]);

  useEffect(() => {
    listTables(orgId).then(setTables).catch(() => setTables([]));
    const loadItems = () =>
      listItems(orgId)
        .then((items) => {
          setStationOf(Object.fromEntries(items.map((i) => [i.id, i.station ?? "kitchen"])));
          setLowItems(items.filter((i) => i.stock != null && i.stock <= (i.low_stock_at ?? 5)).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0)));
        })
        .catch(() => setStationOf({}));
    void loadItems();
    const it = window.setInterval(() => void loadItems(), 30000);
    void refresh();
    const t = window.setInterval(() => void refresh(), 5000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(it);
    };
  }, [orgId, refresh]);

  // Timers on each order tick every 15 s. Late orders replay a reminder sound once a minute.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);
  const lateOf = useCallback(
    (o: DineOrder, at: number) => {
      const mins = (at - new Date(o.created_at).getTime()) / 60000;
      if (o.status === "pending") return mins >= venue.accept_alert_min ? "accept" : "";
      if (o.status === "accepted" || o.status === "preparing") return mins >= venue.serve_alert_min && !readyRef.current(o) ? "serve" : "";
      return "";
    },
    [venue.accept_alert_min, venue.serve_alert_min],
  );
  const readyRef = useRef<(o: DineOrder) => boolean>(() => false);
  readyRef.current = (o) => {
    const need = [...new Set(o.items.filter((l) => !l.unavailable).map((l) => stationOf[l.id] ?? "kitchen"))];
    return need.length > 0 && need.every((st) => o.station_done?.[st as Station]);
  };
  const lastLate = useRef(0);
  useEffect(() => {
    if (!board || !prefs.lateRepeat) return;
    const anyLate = board.orders.some((o) => lateOf(o, now)) || board.calls.some((c) => c.kind === "chase");
    if (anyLate && now - lastLate.current >= 60000) {
      lastLate.current = now;
      playSound(prefs, "late");
    }
  }, [board, now, prefs, lateOf]);

  const tableName = (id: string) => tables.find((t) => t.id === id)?.name ?? "Table";
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  if (!board) return <p className="text-mute">Loading live orders…</p>;
  const queue = board.orders.filter((o) => o.status === "pending" || o.status === "accepted" || o.status === "preparing");
  const visitOf = (tableId: string) => board.visits.find((v) => v.table_id === tableId);
  const totalOf = (visitId: string) =>
    Math.max(0, board.orders.filter((o) => o.visit_id === visitId && o.status !== "rejected").reduce((n, o) => n + o.total, 0) - (board.visits.find((v) => v.id === visitId)?.discount ?? 0));
  const openVisit = board.visits.find((v) => v.id === openId);

  const lateCount = queue.filter((o) => lateOf(o, now)).length;
  /** Stations this order needs, and which of them have marked their part ready. */
  const readiness = (o: DineOrder) => {
    const need = [...new Set(o.items.filter((l) => !l.unavailable).map((l) => stationOf[l.id] ?? "kitchen"))] as Station[];
    const done = need.filter((st) => o.station_done?.[st]);
    return { need, done, all: need.length > 0 && done.length === need.length };
  };
  const readyCount = queue.filter((o) => o.status !== "pending" && readiness(o).all).length;
  return (
    <div className="kd-board grid gap-5" data-board-theme={prefs.theme}>
      <div className="flex flex-wrap items-center gap-3">
        <Notice tone={venue.accepting_orders ? "ok" : "warn"}>
          {venue.accepting_orders ? "Taking orders from tables." : "Table ordering is paused (Settings)."}{" "}
          {venue.require_approval ? "New orders wait for you to accept them." : "New orders go straight to preparing."}
        </Notice>
        <Button size="sm" variant="ghost" onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })} aria-pressed={!prefs.muted}>
          {prefs.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />} Sound {prefs.muted ? "off" : "on"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowDevice(true)}>
          <Settings2 className="size-4" /> This device
        </Button>
      </div>

      {venue.bank_changed_at && Date.now() - new Date(venue.bank_changed_at).getTime() < 7 * 86400000 && (
        <Notice tone="warn">
          The bank details guests pay into were changed on {new Date(venue.bank_changed_at).toLocaleString()}. If you didn't do this, check Settings now.
        </Notice>
      )}
      {lowItems.length > 0 && (
        <Notice tone="warn">
          <b>Running low:</b>{" "}
          {lowItems
            .slice(0, 8)
            .map((i) => `${i.name} (${i.stock === 0 ? "sold out" : `${i.stock} left`})`)
            .join(", ")}
          {lowItems.length > 8 ? ` and ${lowItems.length - 8} more` : ""}. Restock in the Stock tab.
        </Notice>
      )}
      {readyCount > 0 && (
        <Notice tone="ok">
          <Check className="mr-1 inline size-4" />
          {readyCount === 1 ? "1 order is" : `${readyCount} orders are`} ready. Take {readyCount === 1 ? "it" : "them"} to the table, then tap Served.
        </Notice>
      )}
      {lateCount > 0 && (
        <Notice tone="warn">
          <AlarmClock className="mr-1 inline size-4" />
          {lateCount === 1 ? "1 order is" : `${lateCount} orders are`} taking longer than your target. They are marked in red below.
        </Notice>
      )}
      {board.calls.length > 0 && (
        <Panel title="Needs attention">
          <ul className="grid gap-2">
            {board.calls.map((c) => (
              <li key={c.id} className={clsx("flex flex-wrap items-center gap-3 rounded-xl p-3", c.kind === "chase" ? "bg-danger-soft" : c.kind === "waiter" ? "bg-warn-soft" : "bg-gold-soft")}>
                {c.kind === "receipt" ? <Receipt className="size-5" /> : c.kind === "chase" ? <AlarmClock className="size-5" /> : c.kind === "waiter" ? <BellRing className="size-5" /> : <CreditCard className="size-5" />}
                <span className="flex-1">
                  <b>{tableName(c.table_id)}</b> {CALL_LABEL[c.kind]}
                  {c.amount ? <b> · {money(c.amount, cur)}</b> : null}
                  <span className="text-mute"> · {new Date(c.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                  {c.claimed_by && <span className="ml-2 rounded-full bg-ok-soft px-2 py-0.5 text-xs font-semibold">{c.claimed_by} is on it</span>}
                </span>
                {c.visit_id && (
                  <Button size="sm" onClick={() => setOpenId(c.visit_id!)}>
                    Open bill
                  </Button>
                )}
                <Button size="sm" variant="primary" onClick={() => void act(() => finishCall(c.id))}>
                  <Check className="size-4" /> Done
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={`Orders in progress (${queue.length})`}>
        {queue.length === 0 ? (
          <p className="text-mute">No orders waiting. New orders appear here with a sound.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {queue.map((o) => (
              <li
                key={o.id}
                className={clsx(
                  "rounded-2xl border p-4",
                  o.status !== "pending" && readiness(o).all
                    ? "border-ok bg-ok-soft ring-2 ring-ok/40"
                    : lateOf(o, now)
                      ? "border-danger bg-danger-soft ring-2 ring-danger/40"
                      : o.status === "pending"
                        ? "border-gold bg-gold-soft/50"
                        : "border-line",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <b className="font-display text-lg">{tableName(o.table_id)}</b>
                  <span className="rounded-full bg-sunk px-2.5 py-0.5 text-xs font-semibold">
                    {o.status !== "pending" && readiness(o).all ? "Ready to serve" : STATUS_LABEL[o.status]}
                  </span>
                </div>
                {o.status !== "pending" && readiness(o).need.length > 1 && (
                  <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    {readiness(o).need.map((st) => (
                      <span key={st} className={clsx("rounded-full px-2 py-0.5 font-semibold", o.station_done?.[st] ? "bg-ok-soft text-ink" : "bg-sunk text-mute")}>
                        {st === "bar" ? "Bar" : "Kitchen"} {o.station_done?.[st] ? "ready" : "making"}
                      </span>
                    ))}
                  </p>
                )}
                <p className={clsx("text-xs", lateOf(o, now) ? "font-semibold text-danger" : "text-mute")}>
                  {new Date(o.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · waiting {Math.max(0, Math.floor((now - new Date(o.created_at).getTime()) / 60000))} min
                  {lateOf(o, now) === "accept" && " · not accepted yet"}
                  {lateOf(o, now) === "serve" && " · late"}
                </p>
                <ul className="my-2 grid gap-1 text-[15px]">
                  {o.items.map((l, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className={clsx("flex-1", l.unavailable && "text-mute line-through")}>
                        <b>{l.qty}×</b> {l.name}
                        {l.note ? <em className="text-mute"> · {l.note}</em> : null}
                      </span>
                      {l.unavailable ? (
                        <span className="text-xs font-semibold text-danger">Finished</span>
                      ) : (
                        <button
                          type="button"
                          className="rounded-md px-1.5 text-xs font-semibold text-danger hover:bg-danger-soft"
                          title="This item has run out"
                          onClick={() => {
                            if (!window.confirm(`${l.name} has run out? The guest will be told, it comes off their bill, and it will show as sold out on the menu.`)) return;
                            void act(() => markLineFinished(o, i, true));
                          }}
                        >
                          Finished?
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {o.note && <p className="mb-2 rounded-lg bg-sunk p-2 text-sm">“{o.note}”</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto font-semibold">{money(o.total, cur)}</span>
                  {o.status === "pending" && (
                    <Button size="sm" variant="danger" onClick={() => void act(() => setOrderStatus(o.id, "rejected"))}>
                      Reject
                    </Button>
                  )}
                  {NEXT[o.status] && (
                    <Button size="sm" variant="primary" onClick={() => void act(() => setOrderStatus(o.id, NEXT[o.status]!.to))}>
                      {NEXT[o.status]!.label}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Tables" description="Tap a table to see its bill, take payment and close it for the next guests.">
        {tables.length === 0 ? (
          <p className="text-mute">Add tables in “Tables & QR”.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {tables
              .filter((t) => t.active)
              .map((t) => {
                const v = visitOf(t.id);
                const calls = board.calls.filter((c) => c.table_id === t.id).length;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => (v ? setOpenId(v.id) : venue.require_open_table ? void act(() => openTable(orgId, t.id)) : undefined)}
                      className={clsx(
                        "w-full rounded-2xl p-3 text-left shadow-card transition",
                        v ? (v.payment === "paid" ? "bg-ok-soft" : "bg-card hover:bg-sunk") : "bg-sunk text-mute",
                        calls > 0 && "ring-2 ring-gold",
                      )}
                    >
                      <b className="block text-ink">{t.name}</b>
                      {v ? (
                        <>
                          <span className="block text-sm text-ink">{money(totalOf(v.id), cur)}</span>
                          <span className="block text-xs">
                            {v.payment !== "paid" && v.paid_amount > 0 ? `Part paid · ${money(Math.max(0, totalOf(v.id) - v.paid_amount), cur)} left` : PAY_LABEL[v.payment]}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm">{venue.require_open_table ? "Free · tap to open" : "Free"}</span>
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </Panel>

      {showDevice && <DeviceDialog prefs={prefs} onChange={setPrefs} onClose={() => setShowDevice(false)} />}
      {openVisit && (
        <BillDialog
          visit={openVisit}
          orders={board.orders.filter((o) => o.visit_id === openVisit.id)}
          table={tableName(openVisit.table_id)}
          currency={cur}
          onClose={() => setOpenId("")}
          act={act}
        />
      )}
    </div>
  );
}

/** Waiters join from one link with their name, pick their tables and get alerts on their own phone. */
function WaiterPhones({ orgId, venue, onChanged }: { orgId: string; venue: DineVenue; onChanged: (v: DineVenue) => void }) {
  const [list, setList] = useState<StaffWaiter[] | null>(null);
  const [tables, setTables] = useState<DineTable[]>([]);
  const [qr, setQr] = useState("");
  const url = waiterUrl(venue.waiter_key);
  const load = useCallback(() => {
    listWaiters(orgId).then(setList).catch(() => setList([]));
    listTables(orgId).then(setTables).catch(() => setTables([]));
  }, [orgId]);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, [load]);
  useEffect(() => {
    void toDataURL(url, { margin: 1, width: 360 }).then(setQr);
  }, [url]);
  const seenText = (iso: string | null) => {
    if (!iso) return "Hasn't opened it yet";
    const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    return m < 3 ? "Online now" : m < 60 ? `Seen ${m} min ago` : m < 1440 ? `Seen ${Math.floor(m / 60)} h ago` : `Seen ${new Date(iso).toLocaleDateString()}`;
  };
  const tableNames = (ids: string[] | null) => (ids ? ids.map((id) => tables.find((t) => t.id === id)?.name).filter(Boolean).join(", ") || "No tables" : "All tables");
  return (
    <Panel
      title="Waiters' phones"
      description="Each waiter scans this code once and types their name. Their phone then buzzes when a table calls, wants to pay, or when food is ready, even when it's locked."
      action={
        <Button
          size="sm"
          variant="ghost"
          title="Use this if the link was shared outside your staff. Waiters who already joined stay until you remove them."
          onClick={async () => {
            if (!window.confirm("Make a new waiter link? New waiters will need the new link. Waiters who already joined keep working.")) return;
            try {
              await resetWaiterKey(orgId);
              const v = await getVenue(orgId);
              if (v) onChanged(v);
              toast.success("New waiter link made");
            } catch (e) {
              toast.error(errText(e));
            }
          }}
        >
          <RefreshCw className="size-4" /> New link
        </Button>
      }
    >
      <div className="grid gap-5 md:grid-cols-[220px_1fr]">
        <div className="grid content-start justify-items-center gap-2 rounded-2xl border border-line p-4 text-center">
          <Smartphone className="size-5 text-gold-deep" />
          {qr && <img src={qr} alt="QR code for waiters to join" className="size-40 rounded-lg bg-white p-1" />}
          <p className="text-xs text-mute">Waiters scan this with their phone camera</p>
          <Button size="sm" onClick={() => void navigator.clipboard?.writeText(url).then(() => toast.success("Link copied. Send it to your waiters on WhatsApp."))}>
            <Copy className="size-4" /> Copy link
          </Button>
        </div>
        <div>
          <h3 className="mb-2 flex items-center gap-2 font-semibold">
            <Users className="size-4" /> Joined ({list?.length ?? 0})
          </h3>
          {list && list.length === 0 ? (
            <p className="text-mute">No waiters yet. When they join, they appear here.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {(list ?? []).map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-40 flex-1">
                    <b>{w.name}</b>
                    <p className="text-sm text-mute">
                      {tableNames(w.tables)} · {seenText(w.last_seen)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      if (!window.confirm(`Remove ${w.name}? Their phone stops getting alerts and can't see orders.`)) return;
                      try {
                        await removeWaiter(w.id);
                        load();
                      } catch (e) {
                        toast.error(errText(e));
                      }
                    }}
                  >
                    <Trash2 className="size-4" /> Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-mute">
            Waiters can take calls, accept orders and mark them served. Only you can mark bills as paid and close tables. Remove anyone who leaves your staff.
          </p>
        </div>
      </div>
    </Panel>
  );
}

/** Links for kitchen and bar tablets. They open without a password; a new link cancels the old one. */
function StationLinks({ orgId, venue, onChanged }: { orgId: string; venue: DineVenue; onChanged: (v: DineVenue) => void }) {
  const [qr, setQr] = useState<Record<string, string>>({});
  const screens: { id: Station | "all"; label: string; hint: string; icon: typeof ChefHat }[] = [
    { id: "kitchen", label: "Kitchen screen", hint: "Food only", icon: ChefHat },
    { id: "bar", label: "Bar screen", hint: "Drinks only", icon: Wine },
    { id: "all", label: "One screen for everything", hint: "For small places with one counter", icon: Monitor },
  ];
  useEffect(() => {
    void (async () => {
      const out: Record<string, string> = {};
      for (const sc of ["kitchen", "bar", "all"] as const) out[sc] = await toDataURL(stationUrl(venue.station_key, sc), { margin: 1, width: 360 });
      setQr(out);
    })();
  }, [venue.station_key]);
  return (
    <Panel
      title="Kitchen and bar screens"
      description="Open one of these links on a tablet, phone or TV browser in the kitchen or bar. Orders appear there as tickets. Staff tap Ready, and the waiters see it on the Live screen."
      action={
        <Button
          size="sm"
          variant="ghost"
          title="Use this if a link was shared with the wrong person or a tablet was lost."
          onClick={async () => {
            if (!window.confirm("Make new screen links? Tablets on the old links stop working, so you'll open the new links on them.")) return;
            try {
              await resetStationKey(orgId);
              const v = await getVenue(orgId);
              if (v) onChanged(v);
              toast.success("New links made. Open them on your screens.");
            } catch (e) {
              toast.error(errText(e));
            }
          }}
        >
          <RefreshCw className="size-4" /> New links
        </Button>
      }
    >
      <div className="grid gap-4 md:grid-cols-3">
        {screens.map((sc) => {
          const url = stationUrl(venue.station_key, sc.id);
          const Icon = sc.icon;
          return (
            <div key={sc.id} className="grid gap-3 rounded-2xl border border-line p-4">
              <div className="flex items-center gap-2">
                <Icon className="size-5 text-gold-deep" />
                <div>
                  <b className="block">{sc.label}</b>
                  <span className="text-xs text-mute">{sc.hint}</span>
                </div>
              </div>
              {qr[sc.id] && <img src={qr[sc.id]} alt={`QR code to open the ${sc.label.toLowerCase()}`} className="mx-auto size-36 rounded-lg bg-white p-1" />}
              <p className="text-center text-xs text-mute">Scan with the kitchen or bar tablet</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(url).then(() => toast.success("Link copied"));
                  }}
                >
                  <Copy className="size-4" /> Copy link
                </Button>
                <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold hover:bg-sunk">
                  <Eye className="size-4" /> Open
                </a>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-mute">
        Each menu item says which screen makes it (Menu tab: tap Kitchen or Bar to switch). Keep these links private: anyone with one can see orders and mark them ready, but can't see money, bank details or change the menu.
      </p>
    </Panel>
  );
}

const THEMES: { id: BoardTheme; label: string; hint: string }[] = [
  { id: "light", label: "Light", hint: "Daytime" },
  { id: "dark", label: "Dark", hint: "Dim lounges, easier on the eyes at night" },
  { id: "bright", label: "High contrast", hint: "Big, bold text for kitchens and bars" },
];

/** Sound and look for this one device. Each waiter's phone or tablet keeps its own choice. */
function DeviceDialog({ prefs, onChange, onClose }: { prefs: DevicePrefs; onChange: (p: DevicePrefs) => void; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title="This device">
      <div className="grid gap-5">
        <p className="text-sm text-mute">These choices only change this phone or tablet. Other staff can pick their own.</p>
        <Field label="Alert sound">
          <div className="flex gap-2">
            <Select value={prefs.sound} onChange={(e) => onChange({ ...prefs, sound: e.target.value as SoundId })}>
              {SOUNDS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </Select>
            <Button type="button" onClick={() => playSound({ ...prefs, muted: false })}>
              <Volume2 className="size-4" /> Test
            </Button>
          </div>
        </Field>
        <Field label={`Volume (${Math.round(prefs.volume * 100)}%)`}>
          <input
            type="range"
            min={10}
            max={100}
            step={10}
            value={Math.round(prefs.volume * 100)}
            onChange={(e) => onChange({ ...prefs, volume: Number(e.target.value) / 100 })}
            onPointerUp={() => playSound({ ...prefs, muted: false })}
            className="w-full accent-[var(--color-gold)]"
          />
        </Field>
        <Toggle
          checked={prefs.lateRepeat}
          onChange={(v) => onChange({ ...prefs, lateRepeat: v })}
          label="Remind me about late orders"
          description="Plays a lower sound once a minute while an order is late or a guest asks about their order."
        />
        <div className="grid gap-2">
          <span className="text-sm font-semibold">Screen look</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChange({ ...prefs, theme: t.id })}
                className={clsx("rounded-xl border p-3 text-left", prefs.theme === t.id ? "border-gold ring-2 ring-gold" : "border-line")}
                aria-pressed={prefs.theme === t.id}
              >
                <span className={clsx("kd-theme-swatch mb-2 block h-8 rounded-lg", `is-${t.id}`)} />
                <b className="block">{t.label}</b>
                <span className="text-xs text-mute">{t.hint}</span>
              </button>
            ))}
          </div>
        </div>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}

/* ───────── Branches ───────── */

/** Every branch on one screen: what's happening now and how today and the week are going. */
function AllBranches({ onOpen }: { onOpen: (orgId: string) => void }) {
  const [rows, setRows] = useState<BranchOverview[] | null>(null);
  useEffect(() => {
    const load = () => branchesOverview().then(setRows).catch(() => setRows([]));
    void load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, []);
  if (!rows) return <p className="text-mute">Loading branches…</p>;
  if (!rows.length) return <p className="text-mute">No branches with table ordering yet.</p>;
  const cur = rows[0]!.currency;
  const sum = (f: (b: BranchOverview) => number) => rows.reduce((n, b) => n + f(b), 0);
  const weekMax = Math.max(1, ...rows.flatMap((b) => b.week.map((d) => d.sales)));
  const weekTotal = (b: BranchOverview) => b.week.reduce((n, d) => n + d.sales, 0);
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales today, all branches" value={money(sum((b) => b.today.sales), cur)} />
        <Stat label="Money in today" value={money(sum((b) => b.today.paid), cur)} />
        <Stat label="Unpaid right now" value={money(sum((b) => b.today.unpaid), cur)} tone={sum((b) => b.today.unpaid) ? "danger" : undefined} />
        <Stat label="Tables open now" value={sum((b) => b.open_tables)} sub={`${sum((b) => b.orders_waiting)} orders in progress`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((b) => (
          <button key={b.org_id} type="button" onClick={() => onOpen(b.org_id)} className="grid gap-3 rounded-2xl bg-card p-4 text-left shadow-card transition hover:ring-2 hover:ring-gold">
            <div className="flex items-start justify-between gap-2">
              <div>
                <b className="font-display text-lg">{b.name}</b>
                <span className="block text-xs text-mute">
                  {b.accepting ? "Taking orders" : "Ordering paused"}
                  {b.role === "manager" ? " · you're a manager" : ""}
                </span>
              </div>
              <Store className="size-5 text-gold-deep" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-sunk p-2">
                <b className="block text-lg">{b.open_tables}</b>
                <span className="text-xs text-mute">tables open</span>
              </div>
              <div className="rounded-xl bg-sunk p-2">
                <b className="block text-lg">{b.orders_waiting}</b>
                <span className="text-xs text-mute">orders</span>
              </div>
              <div className={clsx("rounded-xl p-2", b.calls_waiting ? "bg-warn-soft" : "bg-sunk")}>
                <b className="block text-lg">{b.calls_waiting}</b>
                <span className="text-xs text-mute">calls waiting</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-mute">Today</span>
              <b className="font-display text-xl">{money(b.today.sales, b.currency)}</b>
            </div>
            <p className="-mt-2 text-xs text-mute">
              {b.today.bills} bill{b.today.bills === 1 ? "" : "s"}
              {b.today.unpaid ? ` · ${money(b.today.unpaid, b.currency)} unpaid` : ""}
              {b.today.rating ? ` · ${b.today.rating}★` : ""}
              {b.low_stock ? ` · ${b.low_stock} running low` : ""}
            </p>
            <div className="flex h-12 items-end gap-1" role="img" aria-label={`Sales over the last 7 days: ${money(weekTotal(b), b.currency)}`}>
              {b.week.map((d, i) => (
                <div key={d.day} className={clsx("flex-1 rounded-t", i === 6 ? "bg-gold" : "bg-gold/40")} style={{ height: `${(d.sales / weekMax) * 100}%`, minHeight: d.sales ? 3 : 1 }} title={`${d.day}: ${money(d.sales, b.currency)}`} />
              ))}
            </div>
            <span className="text-xs text-mute">Last 7 days: {money(weekTotal(b), b.currency)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Owner only: add branches, branch managers, brand and shared rewards, copy menus. */
function BranchesPage({ orgId, orgs, onChanged, onOpen }: { orgId: string; orgs: KCOrganisation[]; onChanged: () => Promise<void>; onOpen: (id: string) => void }) {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [mine, setMine] = useState<MyVenue[]>([]);
  const [managedOnlyIds, setManagedOnlyIds] = useState<string[]>([]);
  const [managers, setManagers] = useState<BranchManager[]>([]);
  const [email, setEmail] = useState("");
  const [mname, setMname] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [prices, setPrices] = useState(true);
  const [brandName, setBrandName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    listBrands().then(setBrands).catch(() => setBrands([]));
    myVenues()
      .then((v) => {
        setMine(v.filter((x) => x.role === "owner"));
        setManagedOnlyIds(v.filter((x) => x.role === "manager").map((x) => x.org_id));
      })
      .catch(() => setMine([]));
    listManagers(orgId).then(setManagers).catch(() => setManagers([]));
  }, [orgId]);
  useEffect(load, [load]);
  const here = mine.find((m) => m.org_id === orgId);
  const others = mine.filter((m) => m.org_id !== orgId);
  const brand = brands.find((b) => b.id === here?.group_id);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      load();
      await onChanged();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-5">
      <Panel title="Managers for this branch" description="Add a manager by the email they use for King Codes. They sign in with their own account and see only this branch. They can run orders, the menu, stock, staff and reports, but can't change bank details, add managers or see your other branches.">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return toast.error("Enter the manager's email address.");
            void run(() => addManager(orgId, email, mname), "Manager added. Ask them to sign in to King Codes with that email.").then(() => {
              setEmail("");
              setMname("");
            });
          }}
        >
          <Field label="Name" optional className="w-44">
            <Input value={mname} onChange={(e) => setMname(e.target.value)} placeholder="e.g. Aminu" />
          </Field>
          <Field label="Their email" className="min-w-60 flex-1">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="manager@example.com" />
          </Field>
          <Button type="submit" variant="primary" busy={busy}>
            Add manager
          </Button>
        </form>
        {managers.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
            {managers.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  <b>{m.name || m.email}</b>
                  {m.name && <span className="block text-sm text-mute">{m.email}</span>}
                </span>
                <Button size="sm" variant="ghost" onClick={() => window.confirm(`Remove ${m.name || m.email}? They lose access to this branch straight away.`) && void run(() => removeManager(m.id), "Manager removed")}>
                  <Trash2 className="size-4" /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-mute">They need to confirm their email when they sign up. Until then they can't open the branch.</p>
      </Panel>

      <Panel title="Brand" description="Link your branches as one brand. With shared rewards, a guest who earns points at one branch can use them at any other.">
        {brand ? (
          <div className="grid gap-3">
            <p>
              This branch is part of <b>{brand.name}</b>
              {mine.filter((m) => m.group_id === brand.id).length > 1 ? ` with ${mine.filter((m) => m.group_id === brand.id && m.org_id !== orgId).map((m) => m.name).join(", ")}` : ""}.
            </p>
            <Toggle checked={brand.shared_rewards} onChange={(v) => void run(() => updateBrand(brand.id, { shared_rewards: v }), v ? "Rewards are now shared" : "Each branch now has its own rewards")} label="Share rewards between these branches" description="New members join the whole brand. Members who joined before keep their branch card." />
            <div className="flex flex-wrap gap-2">
              {others
                .filter((o) => o.group_id !== brand.id)
                .map((o) => (
                  <Button key={o.org_id} size="sm" onClick={() => void run(() => setVenueBrand(o.org_id, brand.id), `${o.name} added to ${brand.name}`)}>
                    Add {o.name}
                  </Button>
                ))}
              <Button size="sm" variant="ghost" onClick={() => void run(() => setVenueBrand(orgId, null), "Branch removed from the brand")}>
                Take this branch out of the brand
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            {brands.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {brands.map((b) => (
                  <Button key={b.id} size="sm" onClick={() => void run(() => setVenueBrand(orgId, b.id), `Added to ${b.name}`)}>
                    Join {b.name}
                  </Button>
                ))}
              </div>
            )}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!brandName.trim()) return;
                void run(async () => {
                  const b = await createBrand(brandName.trim(), true);
                  await setVenueBrand(orgId, b.id);
                  setBrandName("");
                }, "Brand created");
              }}
            >
              <Field label="New brand name" className="min-w-60 flex-1">
                <Input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="e.g. Cacid Lounges" />
              </Field>
              <Button type="submit" busy={busy}>
                <Building2 className="size-4" /> Create brand
              </Button>
            </form>
          </div>
        )}
      </Panel>

      {others.length > 0 && (
        <Panel title="Copy a menu" description="Bring items from another branch into this one. Items with the same name aren't copied twice.">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Copy from" className="w-60">
              <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">Choose a branch</option>
                {others.map((o) => (
                  <option key={o.org_id} value={o.org_id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Toggle checked={prices} onChange={setPrices} label="Also update prices of items both branches have" />
            <Button
              variant="primary"
              busy={busy}
              disabled={!copyFrom}
              onClick={() =>
                void run(async () => {
                  const res = await copyMenu(copyFrom, orgId, prices);
                  toast.success(`${res.added} item${res.added === 1 ? "" : "s"} added${prices ? `, ${res.updated} price${res.updated === 1 ? "" : "s"} updated` : ""}`);
                })
              }
            >
              Copy menu
            </Button>
          </div>
        </Panel>
      )}

      <Panel title="Your branches" description="Each branch has its own tables, QR codes, staff, stock and bank details.">
        <ul className="grid gap-2 sm:grid-cols-2">
          {orgs
            .filter((o) => !managedOnlyIds.includes(o.id))
            .map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-3">
                <span>
                  <b>{o.name}</b>
                  <span className="block text-xs text-mute">{mine.find((m) => m.org_id === o.id)?.group_name ?? (mine.some((m) => m.org_id === o.id) ? "No brand" : "Not set up yet")}</span>
                </span>
                {o.id === orgId ? <span className="text-sm text-mute">Open now</span> : <Button size="sm" onClick={() => onOpen(o.id)}>Open</Button>}
              </li>
            ))}
        </ul>
        <div className="mt-4">
          <CreateVenue
            title="Add a branch"
            onCreated={async (id) => {
              await onChanged();
              onOpen(id);
            }}
          />
        </div>
      </Panel>
    </div>
  );
}

/* ───────── Rewards ───────── */

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function RewardsPage({ orgId, venue, onSaved }: { orgId: string; venue: DineVenue; onSaved: (v: DineVenue) => void }) {
  const [f, setF] = useState({
    rewards_on: venue.rewards_on ?? false,
    earn_per: String(venue.earn_per ?? 100),
    point_value: String(venue.point_value ?? 10),
    min_redeem: String(venue.min_redeem ?? 100),
    birthday_treat: venue.birthday_treat ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [find, setFind] = useState("");
  const [editOffer, setEditOffer] = useState<Partial<Offer> | null>(null);
  const [adjust, setAdjust] = useState<Member | null>(null);
  const load = useCallback(() => {
    listMembers(orgId).then(setMembers).catch(() => setMembers([]));
    listOffers(orgId).then(setOffers).catch(() => setOffers([]));
  }, [orgId]);
  useEffect(load, [load]);
  const n = (v: string, d: number) => Math.max(1, Math.round(Number(v) || d));
  const pct = Math.round((n(f.point_value, 10) / n(f.earn_per, 100)) * 1000) / 10;
  const save = async () => {
    setBusy(true);
    try {
      await saveVenue({
        org_id: orgId,
        display_name: venue.display_name,
        rewards_on: f.rewards_on,
        earn_per: n(f.earn_per, 100),
        point_value: n(f.point_value, 10),
        min_redeem: n(f.min_redeem, 100),
        birthday_treat: f.birthday_treat.trim() || null,
      });
      const v = await getVenue(orgId);
      if (v) onSaved(v);
      toast.success("Saved");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const shown = (members ?? []).filter((m) => !find.trim() || `${m.name ?? ""} ${m.phone ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));
  const optedIn = (members ?? []).filter((m) => m.offers_ok && m.phone);
  const soonBirthdays = (members ?? []).filter((m) => {
    if (!m.birth_month || !m.birth_day) return false;
    const now = new Date();
    for (let d = 0; d <= 7; d++) {
      const x = new Date(now.getTime() + d * 86400000);
      if (x.getMonth() + 1 === m.birth_month && x.getDate() === m.birth_day) return true;
    }
    return false;
  });
  const owed = (members ?? []).reduce((s2, m) => s2 + m.points, 0) * n(f.point_value, 10);

  return (
    <div className="grid gap-5">
      <Panel title="Rewards for returning guests" description="Guests join from the menu with one tap. Their card stays on their phone, so nobody can use another person's points.">
        <div className="grid gap-4">
          <Toggle checked={f.rewards_on} onChange={(v) => setF({ ...f, rewards_on: v })} label="Turn on rewards" description="Shows “Join rewards” on the guest menu and lets members use points on their bill." />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={`1 point for every (${venue.currency})`}>
              <Input inputMode="numeric" value={f.earn_per} onChange={(e) => setF({ ...f, earn_per: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field label={`Each point is worth (${venue.currency})`}>
              <Input inputMode="numeric" value={f.point_value} onChange={(e) => setF({ ...f, point_value: e.target.value.replace(/\D/g, "") })} />
            </Field>
            <Field label="Points needed before use">
              <Input inputMode="numeric" value={f.min_redeem} onChange={(e) => setF({ ...f, min_redeem: e.target.value.replace(/\D/g, "") })} />
            </Field>
          </div>
          <Notice tone={pct > 15 ? "warn" : "ok"}>
            Guests get <b>{pct}%</b> back. A guest who spends {money(10000, venue.currency)} earns {Math.floor(10000 / n(f.earn_per, 100))} points, worth {money(Math.floor(10000 / n(f.earn_per, 100)) * n(f.point_value, 10), venue.currency)} next time.
            {pct > 15 ? " That's generous. Most venues give 5–10%." : ""}
          </Notice>
          <Field label="Birthday treat" optional hint="Members who added their birthday see this during their birthday week.">
            <Input value={f.birthday_treat} onChange={(e) => setF({ ...f, birthday_treat: e.target.value })} placeholder="e.g. A free mocktail on us" maxLength={200} />
          </Field>
          <div>
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              Save rewards
            </Button>
          </div>
        </div>
      </Panel>

      <Panel
        title="Offers"
        description="Shown at the top of the guest menu when they're on. Choose days and times for happy hours. Give the discount on the bill (Give a discount) when the guest asks."
        action={
          <Button variant="primary" onClick={() => setEditOffer({ title: "", active: true, members_only: false, days: null })}>
            <Sparkles className="size-4" /> Add offer
          </Button>
        }
      >
        {offers.length === 0 ? (
          <p className="text-mute">No offers yet. For example: “Happy hour: cocktails 2 for 1”, Fridays 5pm to 8pm.</p>
        ) : (
          <ul className="divide-y divide-line">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1">
                  <b className={clsx(!o.active && "text-mute line-through")}>{o.title}</b>
                  <p className="text-sm text-mute">
                    {o.days?.length ? o.days.map((d) => DAY_NAMES[d]).join(", ") : "Every day"}
                    {o.starts && o.ends ? ` · ${o.starts.slice(0, 5)}–${o.ends.slice(0, 5)}` : ""}
                    {o.members_only ? " · members only" : ""}
                  </p>
                </div>
                <Toggle checked={o.active} onChange={(v) => void saveOffer({ id: o.id, org_id: orgId, title: o.title, active: v }).then(load)} label={o.active ? "On" : "Off"} />
                <Button size="sm" onClick={() => setEditOffer(o)}>
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Members" value={String(members?.length ?? 0)} />
        <Stat label="Agreed to offers" value={String(optedIn.length)} />
        <Stat label="Birthdays this week" value={String(soonBirthdays.length)} />
        <Stat label="Points not yet used" value={money(owed, venue.currency)} sub="what members could still take off bills" />
      </div>

      <Panel
        title="Members"
        action={
          optedIn.length > 0 ? (
            <Button
              size="sm"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(optedIn.map((m) => `${m.name ?? ""}\t${m.phone}`).join("\n"))
                  .then(() => toast.success(`Copied ${optedIn.length} numbers. Paste them into a WhatsApp broadcast list.`))
              }
            >
              <Copy className="size-4" /> Copy numbers ({optedIn.length})
            </Button>
          ) : null
        }
      >
        <div className="mb-3 flex items-center gap-2">
          <Search className="size-4 text-mute" />
          <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name or phone" className="max-w-xs" />
        </div>
        {!members ? (
          <p className="text-mute">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-mute">{members.length ? "No one matches." : "No members yet. When rewards are on, guests join from the menu."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="text-mute">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Member</th>
                  <th className="py-2 pr-3 font-semibold">Visits</th>
                  <th className="py-2 pr-3 font-semibold">Spent</th>
                  <th className="py-2 pr-3 font-semibold">Points</th>
                  <th className="py-2 pr-3 font-semibold">Last visit</th>
                  <th className="py-2 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 300).map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3">
                      <b>{m.name || "No name"}</b>
                      {soonBirthdays.includes(m) && <Cake className="ml-1 inline size-4 text-gold-deep" aria-label="Birthday this week" />}
                      <span className="block text-xs text-mute">
                        {m.phone ?? "No phone"}
                        {m.offers_ok ? " · offers OK" : ""}
                      </span>
                    </td>
                    <td className="py-2 pr-3">{m.visits}</td>
                    <td className="py-2 pr-3">{money(m.spent, venue.currency)}</td>
                    <td className="py-2 pr-3">
                      <b>{m.points}</b>
                    </td>
                    <td className="py-2 pr-3 text-mute">{m.last_visit ? new Date(m.last_visit).toLocaleDateString() : "–"}</td>
                    <td className="py-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setAdjust(m)}>
                        Points
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editOffer && (
        <OfferDialog
          orgId={orgId}
          offer={editOffer}
          onClose={() => setEditOffer(null)}
          onSaved={() => {
            setEditOffer(null);
            load();
          }}
        />
      )}
      {adjust && (
        <AdjustPointsDialog
          member={adjust}
          onClose={() => setAdjust(null)}
          onSaved={() => {
            setAdjust(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function OfferDialog({ orgId, offer, onClose, onSaved }: { orgId: string; offer: Partial<Offer>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: offer.title ?? "",
    details: offer.details ?? "",
    days: offer.days ?? [],
    timed: !!(offer.starts && offer.ends),
    starts: offer.starts?.slice(0, 5) ?? "17:00",
    ends: offer.ends?.slice(0, 5) ?? "20:00",
    members_only: offer.members_only ?? false,
  });
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onClose} title={offer.id ? "Edit offer" : "Add offer"}>
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!f.title.trim()) return toast.error("Give the offer a title.");
          setBusy(true);
          try {
            await saveOffer({
              id: offer.id,
              org_id: orgId,
              title: f.title.trim(),
              details: f.details.trim() || null,
              days: f.days.length && f.days.length < 7 ? f.days.slice().sort() : null,
              starts: f.timed ? f.starts : null,
              ends: f.timed ? f.ends : null,
              members_only: f.members_only,
              active: offer.active ?? true,
            });
            onSaved();
          } catch (err) {
            toast.error(errText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Title">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} placeholder="e.g. Happy hour: cocktails 2 for 1" autoFocus />
        </Field>
        <Field label="Details" optional>
          <Input value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} maxLength={300} placeholder="e.g. Ask your waiter" />
        </Field>
        <div className="grid gap-2">
          <span className="text-sm font-semibold">Days</span>
          <div className="flex flex-wrap gap-1.5">
            {DAY_NAMES.map((d, i) => {
              const on = f.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  className={clsx("rounded-full border px-3 py-1.5 text-sm font-semibold", on ? "border-gold bg-gold-soft" : "border-line text-mute")}
                  onClick={() => setF({ ...f, days: on ? f.days.filter((x) => x !== i) : [...f.days, i] })}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-mute">{f.days.length === 0 || f.days.length === 7 ? "Every day" : ""}</span>
        </div>
        <Toggle checked={f.timed} onChange={(v) => setF({ ...f, timed: v })} label="Only at certain times" />
        {f.timed && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="From">
              <Input type="time" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} />
            </Field>
            <Field label="Until">
              <Input type="time" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} />
            </Field>
          </div>
        )}
        <Toggle checked={f.members_only} onChange={(v) => setF({ ...f, members_only: v })} label="Members only" description="Only guests with a rewards card see it. A good reason to join." />
        <div className="flex justify-between gap-2">
          {offer.id ? (
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                if (!window.confirm("Delete this offer?")) return;
                void deleteOffer(offer.id!).then(onSaved).catch((e) => toast.error(errText(e)));
              }}
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" busy={busy}>
            Save offer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AdjustPointsDialog({ member, onClose, onSaved }: { member: Member; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onClose} title={`${member.name || "Member"} · ${member.points} points`}>
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const n = Math.round(Number(qty) || 0);
          if (n <= 0) return toast.error("Enter how many points.");
          setBusy(true);
          try {
            await adjustPoints(member.id, mode === "add" ? n : -n, note.trim());
            toast.success("Points updated");
            onSaved();
          } catch (err) {
            toast.error(errText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Segmented<"add" | "remove">
          value={mode}
          onChange={setMode}
          options={[
            { value: "add", label: "Add points" },
            { value: "remove", label: "Remove points" },
          ]}
        />
        <Field label="Points">
          <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} autoFocus />
        </Field>
        <Field label="Reason" hint="Kept in the history. E.g. moved from old phone, apology, mistake.">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          Save
        </Button>
      </form>
    </Dialog>
  );
}

/* ───────── Stock ───────── */

const REASON_LABEL: Record<StockMove["reason"], string> = {
  start: "Started counting",
  order: "Ordered",
  rejected: "Order rejected, put back",
  finished: "Ran out early",
  restock: "Delivery",
  count: "Shelf count",
  adjust: "Corrected",
  stop: "Stopped counting",
};

function StockPage({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const [items, setItems] = useState<DineItem[] | null>(null);
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [dialog, setDialog] = useState<null | { kind: "add" | "start" | "history"; item: DineItem } | { kind: "count" }>(null);
  const weekAgo = useMemo(() => new Date(Date.now() - 7 * 86400000).toISOString(), []);
  const load = useCallback(() => {
    listItems(orgId).then(setItems).catch(() => setItems([]));
    stockMoves(orgId, weekAgo).then(setMoves).catch(() => setMoves([]));
  }, [orgId, weekAgo]);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, [load]);
  if (!items) return <p className="text-mute">Loading stock…</p>;

  const tracked = items.filter((i) => i.stock != null);
  const untracked = items.filter((i) => i.stock == null);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const soldToday = (id: string) =>
    moves.filter((m) => m.item_id === id && new Date(m.created_at) >= startOfDay).reduce((n, m) => n + (m.reason === "order" ? -m.change : m.reason === "rejected" ? -m.change : 0), 0);
  // Missing = shelf counts that found less than the system expected, over the last 7 days.
  const missing = tracked
    .map((i) => {
      const qty = -moves.filter((m) => m.item_id === i.id && m.reason === "count" && m.change < 0).reduce((n, m) => n + m.change, 0);
      return { item: i, qty, value: qty * i.price };
    })
    .filter((x) => x.qty > 0)
    .sort((a, b) => b.value - a.value);
  const missingValue = missing.reduce((n, x) => n + x.value, 0);
  const low = tracked.filter((i) => i.stock! > 0 && i.stock! <= (i.low_stock_at ?? 5)).length;
  const out = tracked.filter((i) => i.stock === 0).length;

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Items counted" value={String(tracked.length)} />
        <Stat label="Running low" value={String(low)} />
        <Stat label="Sold out" value={String(out)} />
        <Stat label="Missing in counts (7 days)" value={money(missingValue, venue.currency)} tone={missingValue > 0 ? "danger" : undefined} />
      </div>

      <Panel
        title="Stock"
        description="Each order takes from the count automatically. When a delivery arrives, add it. At closing, do a shelf count to see if anything is missing."
        action={
          tracked.length > 0 ? (
            <Button variant="primary" onClick={() => setDialog({ kind: "count" })}>
              <ClipboardList className="size-4" /> Do a shelf count
            </Button>
          ) : null
        }
      >
        {tracked.length === 0 ? (
          <p className="text-mute">No items are being counted yet. Choose items below to start, for example your drinks.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead className="text-sm text-mute">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Item</th>
                  <th className="py-2 pr-3 font-semibold">In stock</th>
                  <th className="py-2 pr-3 font-semibold">Sold today</th>
                  <th className="py-2 pr-3 font-semibold">Warn at</th>
                  <th className="py-2 font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {tracked
                  .slice()
                  .sort((a, b) => (a.stock ?? 0) - (a.low_stock_at ?? 5) - ((b.stock ?? 0) - (b.low_stock_at ?? 5)))
                  .map((i) => (
                    <tr key={i.id} className="border-b border-line last:border-0">
                      <td className="py-3 pr-3">
                        <b>{i.name}</b>
                        <span className="block text-xs text-mute">{i.category}</span>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={clsx(
                            "rounded-full px-3 py-1 font-display text-lg font-semibold",
                            i.stock === 0 ? "bg-danger-soft text-danger" : i.stock! <= (i.low_stock_at ?? 5) ? "bg-warn-soft" : "bg-ok-soft",
                          )}
                        >
                          {i.stock === 0 ? "Sold out" : i.stock}
                        </span>
                      </td>
                      <td className="py-3 pr-3">{soldToday(i.id)}</td>
                      <td className="py-3 pr-3 text-mute">{i.low_stock_at ?? 5}</td>
                      <td className="py-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button size="sm" onClick={() => setDialog({ kind: "add", item: i })}>
                            <PackagePlus className="size-4" /> Delivery
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "history", item: i })} aria-label={`History for ${i.name}`}>
                            <History className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {missing.length > 0 && (
        <Panel title="Missing in shelf counts (last 7 days)" description="Shelf counts that found less than what orders say should be there. Check for unrecorded drinks, breakages or theft.">
          <ul className="divide-y divide-line">
            {missing.map((x) => (
              <li key={x.item.id} className="flex justify-between gap-3 py-2">
                <span>
                  <b>{x.qty}</b> × {x.item.name}
                </span>
                <b className="text-danger">{money(x.value, venue.currency)}</b>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {untracked.length > 0 && (
        <Panel title="Not counted" description="Food made fresh usually isn't counted. Bottles, cans and packs usually are.">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {untracked.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-3">
                <span>
                  <b className="block">{i.name}</b>
                  <span className="text-xs text-mute">{i.category}</span>
                </span>
                <Button size="sm" onClick={() => setDialog({ kind: "start", item: i })}>
                  Start counting
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {dialog?.kind === "add" || dialog?.kind === "start" ? (
        <StockNumberDialog
          item={dialog.item}
          mode={dialog.kind}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            load();
          }}
        />
      ) : null}
      {dialog?.kind === "history" && <StockHistory orgId={orgId} item={dialog.item} onClose={() => setDialog(null)} />}
      {dialog?.kind === "count" && (
        <ShelfCount
          items={tracked}
          currency={venue.currency}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function StockNumberDialog({ item, mode, onClose, onDone }: { item: DineItem; mode: "add" | "start"; onClose: () => void; onDone: () => void }) {
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Math.round(Number(qty) || 0);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === "add" && n <= 0) return toast.error("Enter how many arrived.");
    setBusy(true);
    try {
      await stockSet(item.id, mode === "add" ? "add" : "set", n, note.trim() || undefined);
      toast.success(mode === "add" ? `Added ${n} ${item.name}` : `Now counting ${item.name}`);
      onDone();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={mode === "add" ? `Delivery: ${item.name}` : `Start counting ${item.name}`}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label={mode === "add" ? "How many arrived?" : "How many do you have right now?"} hint={mode === "add" ? `In stock now: ${item.stock}. After: ${(item.stock ?? 0) + n}.` : undefined}>
          <Input inputMode="numeric" autoFocus value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 24" />
        </Field>
        <Field label="Note" optional>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === "add" ? "e.g. 2 crates from the supplier" : ""} />
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          {mode === "add" ? "Add to stock" : "Start counting"}
        </Button>
      </form>
    </Dialog>
  );
}

function StockHistory({ orgId, item, onClose }: { orgId: string; item: DineItem; onClose: () => void }) {
  const [moves, setMoves] = useState<StockMove[] | null>(null);
  useEffect(() => {
    stockMoves(orgId, new Date(Date.now() - 30 * 86400000).toISOString(), item.id).then(setMoves).catch(() => setMoves([]));
  }, [orgId, item.id]);
  return (
    <Dialog open onClose={onClose} title={`${item.name} · last 30 days`}>
      {!moves ? (
        <p className="text-mute">Loading…</p>
      ) : moves.length === 0 ? (
        <p className="text-mute">Nothing recorded yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {moves.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-2">
              <span>
                <b className="block">{REASON_LABEL[m.reason]}</b>
                <span className="text-xs text-mute">
                  {new Date(m.created_at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  {m.note ? ` · ${m.note}` : ""}
                </span>
              </span>
              <span className="text-right">
                <b className={clsx(m.change > 0 ? "text-ok" : m.change < 0 ? (m.reason === "count" || m.reason === "finished" ? "text-danger" : "") : "text-mute")}>
                  {m.change > 0 ? `+${m.change}` : m.change}
                </b>
                <span className="block text-xs text-mute">{m.after == null ? "" : `→ ${m.after}`}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** End-of-night count: type what's actually on the shelf, see what's missing before saving. */
function ShelfCount({ items, currency, onClose, onDone }: { items: DineItem[]; currency: string; onClose: () => void; onDone: () => void }) {
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const rows = items
    .filter((i) => counted[i.id] !== undefined && counted[i.id] !== "")
    .map((i) => {
      const c = Math.round(Number(counted[i.id]) || 0);
      return { item: i, counted: c, diff: c - (i.stock ?? 0) };
    });
  const missingValue = rows.filter((r) => r.diff < 0).reduce((n, r) => n - r.diff * r.item.price, 0);
  const save = async () => {
    setBusy(true);
    try {
      for (const r of rows) if (r.diff !== 0) await stockSet(r.item.id, "count", r.counted, "Shelf count");
      toast.success(rows.some((r) => r.diff !== 0) ? "Count saved" : "Count saved. Everything matched.");
      onDone();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={review ? "Check before saving" : "Shelf count"} wide>
      {!review ? (
        <div className="grid gap-4">
          <p className="text-sm text-mute">Count what is actually there and type it. Leave an item empty to skip it.</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
                <span>
                  <b className="block">{i.name}</b>
                  <span className="text-xs text-mute">System says {i.stock}</span>
                </span>
                <Input
                  inputMode="numeric"
                  aria-label={`Counted ${i.name}`}
                  className="w-24 text-center"
                  value={counted[i.id] ?? ""}
                  onChange={(e) => setCounted((c) => ({ ...c, [i.id]: e.target.value.replace(/\D/g, "") }))}
                />
              </li>
            ))}
          </ul>
          <Button variant="primary" disabled={rows.length === 0} onClick={() => setReview(true)}>
            Check {rows.length} item{rows.length === 1 ? "" : "s"}
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.item.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <b>{r.item.name}</b>
                  <span className="block text-xs text-mute">
                    System {r.item.stock} · counted {r.counted}
                  </span>
                </span>
                <b className={clsx(r.diff < 0 ? "text-danger" : r.diff > 0 ? "text-ok" : "text-mute")}>
                  {r.diff === 0 ? "Matches" : r.diff < 0 ? `${-r.diff} missing` : `${r.diff} extra`}
                </b>
              </li>
            ))}
          </ul>
          {missingValue > 0 ? (
            <Notice tone="warn">
              Missing stock is worth <b>{money(missingValue, currency)}</b> at menu prices.
            </Notice>
          ) : (
            <Notice tone="ok">Nothing missing.</Notice>
          )}
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setReview(false)}>
              Back
            </Button>
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              Save count
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

const METHOD_LABEL: Record<string, string> = { pos: "Card (POS)", cash: "Cash", transfer: "Transfer", split: "Split" };

function BillDialog({
  visit,
  orders,
  table,
  currency,
  onClose,
  act,
}: {
  visit: DineVisit;
  orders: DineOrder[];
  table: string;
  currency: string;
  onClose: () => void;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [parts, setParts] = useState<PayPart[] | null>(null);
  const [receipts, setReceipts] = useState<Record<string, string | null>>({});
  const [oldReceipt, setOldReceipt] = useState<string | null>(null);
  const [method, setMethod] = useState<PayMethod>("pos");
  const subtotal = orders.filter((o) => o.status !== "rejected").reduce((n, o) => n + o.total, 0);
  const total = Math.max(0, subtotal - (visit.discount ?? 0));
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discAmt, setDiscAmt] = useState(String(visit.manual_discount || ""));
  const [discNote, setDiscNote] = useState(visit.discount_note ?? "");

  const loadParts = useCallback(() => listPayments(visit.id).then(setParts).catch(() => setParts([])), [visit.id]);
  useEffect(() => {
    void loadParts();
    const t = window.setInterval(() => void loadParts(), 5000);
    return () => window.clearInterval(t);
  }, [loadParts, visit.payment, visit.paid_amount]);
  // Bills paid the old way (before split payments) keep their single receipt.
  useEffect(() => {
    if (parts && parts.length === 0 && (visit.payment === "receipt_uploaded" || visit.paid_method === "transfer")) getReceipt(visit.id).then(setOldReceipt).catch(() => setOldReceipt(null));
  }, [parts, visit.id, visit.payment, visit.paid_method]);

  const doPart = (fn: () => Promise<unknown>) => act(fn).then(() => loadParts());
  const sums = billSums(total, parts ?? []);
  const fullyPaid = visit.payment === "paid" || (total > 0 && sums.paid >= total);

  return (
    <Dialog open onClose={onClose} title={`${table} · bill`} wide>
      <div className="grid gap-4">
        {(visit.guest_name || visit.guest_phone) && (
          <p className="text-sm text-mute">
            Guest: {visit.guest_name}
            {visit.guest_phone ? ` · ${visit.guest_phone}` : ""}
          </p>
        )}
        <ul className="divide-y divide-line">
          {orders.map((o) => (
            <li key={o.id} className={clsx("py-2", o.status === "rejected" && "text-mute line-through")}>
              {o.items.map((l, i) => (
                <div key={i} className={clsx("flex justify-between gap-3", l.unavailable && "text-mute line-through")}>
                  <span>
                    {l.qty} × {l.name}
                    {l.unavailable ? " (finished)" : ""}
                  </span>
                  <span>{money(l.unavailable ? 0 : l.price * l.qty, currency)}</span>
                </div>
              ))}
              <span className="text-xs text-mute">{STATUS_LABEL[o.status]}</span>
            </li>
          ))}
        </ul>

        {((visit.discount ?? 0) > 0 || discountOpen) && (
          <div className="grid gap-2 rounded-xl border border-line p-3">
            <div className="flex justify-between text-sm">
              <span>Items</span>
              <span>{money(subtotal, currency)}</span>
            </div>
            {(visit.points_discount ?? 0) > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5">
                  <Gift className="size-4 text-gold-deep" /> Rewards: {visit.points_used} points
                  <Button size="sm" variant="ghost" onClick={() => window.confirm("Remove the points discount? The points go back to the guest's card.") && void act(() => refundPoints(visit.id))}>
                    Undo
                  </Button>
                </span>
                <span className="text-ok">−{money(visit.points_discount ?? 0, currency)}</span>
              </div>
            )}
            {(visit.manual_discount ?? 0) > 0 && !discountOpen && (
              <div className="flex justify-between text-sm">
                <span>Discount{visit.discount_note ? ` · ${visit.discount_note}` : ""}</span>
                <span className="text-ok">−{money(visit.manual_discount ?? 0, currency)}</span>
              </div>
            )}
            {discountOpen && (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(() => staffDiscount(visit.id, Math.round(Number(discAmt.replace(/\D/g, "")) || 0), discNote)).then(() => setDiscountOpen(false));
                }}
              >
                <Field label={`Discount (${currency})`} className="w-36">
                  <Input inputMode="numeric" autoFocus value={discAmt} onChange={(e) => setDiscAmt(e.target.value.replace(/\D/g, ""))} placeholder="0" />
                </Field>
                <Field label="Reason" optional className="min-w-40 flex-1">
                  <Input value={discNote} onChange={(e) => setDiscNote(e.target.value)} placeholder="e.g. Happy hour, birthday, regular" />
                </Field>
                <Button type="submit" size="sm" variant="primary">
                  Save
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDiscountOpen(false)}>
                  Cancel
                </Button>
              </form>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-sunk p-3">
            <span className="block text-xs text-mute">Total</span>
            <b className="text-lg">{money(total, currency)}</b>
          </div>
          <div className="rounded-xl bg-ok-soft p-3">
            <span className="block text-xs text-mute">Paid</span>
            <b className="text-lg">{money(fullyPaid && !(parts ?? []).length ? total : sums.paid, currency)}</b>
          </div>
          <div className="rounded-xl bg-gold-soft p-3">
            <span className="block text-xs text-mute">Waiting to confirm</span>
            <b className="text-lg">{money(sums.waiting, currency)}</b>
          </div>
          <div className={clsx("rounded-xl p-3", fullyPaid ? "bg-ok-soft" : "bg-danger-soft")}>
            <span className="block text-xs text-mute">Left to pay</span>
            <b className="text-lg">{money(fullyPaid ? 0 : sums.left, currency)}</b>
          </div>
        </div>

        {(parts ?? []).length > 0 && (
          <div className="grid gap-2">
            <h3 className="font-semibold">Payments {parts!.length > 1 ? `(split into ${parts!.length})` : ""}</h3>
            {parts!.map((p) => (
              <div key={p.id} className={clsx("grid gap-2 rounded-xl border p-3", p.status === "paid" ? "border-ok/40 bg-ok-soft/60" : "border-line")}>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-lg">{money(p.amount, currency)}</b>
                  <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-semibold">{METHOD_LABEL[p.method]}</span>
                  <span className="text-sm text-mute">
                    {p.payer ? `${p.payer} · ` : ""}
                    {p.label ?? (p.split === "full" ? "Whole bill" : "")}
                  </span>
                  <span className={clsx("ml-auto text-sm font-semibold", p.status === "paid" ? "text-ok" : "text-gold-deep")}>
                    {p.status === "paid" ? "Paid" : p.status === "receipt" ? "Receipt to check" : "Waiting for the waiter"}
                  </span>
                </div>
                {p.method === "transfer" && (
                  <div>
                    {receipts[p.id] === undefined ? (
                      <Button size="sm" variant="ghost" onClick={() => void getPaymentReceipt(p.id).then((r) => setReceipts((x) => ({ ...x, [p.id]: r })))}>
                        <Receipt className="size-4" /> View receipt
                      </Button>
                    ) : receipts[p.id] ? (
                      <a href={receipts[p.id]!} target="_blank" rel="noreferrer">
                        <img src={receipts[p.id]!} alt="Transfer receipt" className="max-h-72 rounded-lg border border-line" />
                      </a>
                    ) : (
                      <p className="text-sm text-mute">No receipt picture.</p>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {p.status !== "paid" ? (
                    <>
                      <Button
                        size="sm"
                        variant="gold"
                        onClick={() => {
                          if (p.method === "transfer" && !window.confirm(`Did ${money(p.amount, currency)} arrive in your bank account? Receipts can be faked, so check your bank app first.`)) return;
                          void doPart(() => staffPayment(p.id, "paid"));
                        }}
                      >
                        <Check className="size-4" /> Confirm {money(p.amount, currency)} paid
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => window.confirm("Cancel this payment? The guest can pay another way.") && void doPart(() => staffPayment(p.id, "cancel"))}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => window.confirm("Mark this payment as not paid?") && void doPart(() => staffPayment(p.id, "unpaid"))}>
                      Undo
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {sums.waiting > 0 && <Notice tone="warn">For transfers, check your bank app shows the money before you confirm. Receipts can be faked.</Notice>}
          </div>
        )}

        {oldReceipt && (
          <div>
            <Notice tone="warn">Check your bank app shows this money before you confirm. Receipts can be faked.</Notice>
            <a href={oldReceipt} target="_blank" rel="noreferrer" className="mt-2 block">
              <img src={oldReceipt} alt="Transfer receipt uploaded by the guest" className="max-h-96 rounded-xl border border-line" />
            </a>
          </div>
        )}

        {!fullyPaid ? (
          <div className="flex flex-wrap items-end gap-2 rounded-xl bg-sunk p-3">
            <Field label={sums.paid + sums.waiting > 0 ? "Rest paid by" : "Paid by"} className="w-40">
              <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                <option value="pos">Card (POS)</option>
                <option value="transfer">Transfer</option>
                <option value="cash">Cash</option>
              </Select>
            </Field>
            <Button
              variant="gold"
              onClick={() => {
                if (sums.waiting > 0 && !window.confirm("Some payments are still waiting. This replaces them with one payment for everything left. Continue?")) return;
                void doPart(() => markPaid(visit.id, method));
              }}
            >
              <Check className="size-4" /> {sums.paid > 0 ? `Mark the rest (${money(total - sums.paid, currency)}) as paid` : "Mark whole bill as paid"}
            </Button>
          </div>
        ) : (
          <Notice tone="ok">
            Fully paid{visit.paid_method ? ` · ${METHOD_LABEL[visit.paid_method] ?? visit.paid_method}` : ""}.
          </Notice>
        )}
        {!fullyPaid && !discountOpen && (
          <button type="button" className="justify-self-start text-sm font-semibold text-gold-deep underline" onClick={() => setDiscountOpen(true)}>
            {(visit.manual_discount ?? 0) > 0 ? "Change the discount" : "Give a discount"}
          </button>
        )}
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <Button
            variant="ghost"
            onClick={() => {
              if (!fullyPaid && !window.confirm("This bill isn't fully paid. Close the table anyway?")) return;
              void act(() => closeVisit(visit.id)).then(onClose);
            }}
          >
            <X className="size-4" /> Close table for next guests
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Dialog>
  );
}

/* ───────── Menu ───────── */

function MenuEditor({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const [items, setItems] = useState<DineItem[] | null>(null);
  const [edit, setEdit] = useState<Partial<DineItem> | null>(null);
  const load = useCallback(() => listItems(orgId).then(setItems).catch(() => setItems([])), [orgId]);
  useEffect(() => void load(), [load]);
  const cats = useMemo(() => [...new Set((items ?? []).map((i) => i.category))], [items]);

  return (
    <Panel
      title="Menu"
      description="Prices here are the prices guests see and pay. Switch an item to sold out and it can't be ordered."
      action={
        <Button variant="primary" onClick={() => setEdit({ category: cats[0] || "Drinks", available: true })}>
          Add item
        </Button>
      }
    >
      {!items ? (
        <p className="text-mute">Loading…</p>
      ) : items.length === 0 ? (
        <Empty icon={<UtensilsCrossed className="size-6" />} title="No menu items yet">
          Add drinks, food and anything else guests can order.
        </Empty>
      ) : (
        cats.map((c) => (
          <div key={c} className="mb-5">
            <h3 className="mb-2 font-display text-lg">{c}</h3>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {items
                .filter((i) => i.category === c)
                .map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 p-3">
                    {i.photo_url ? <img src={i.photo_url} alt="" className="size-12 rounded-lg object-cover" /> : null}
                    <div className="min-w-40 flex-1">
                      <b>{i.name}</b>
                      {i.description ? <p className="text-sm text-mute">{i.description}</p> : null}
                    </div>
                    <b>{money(i.price, venue.currency)}</b>
                    <button
                      type="button"
                      title="Which screen makes this. Tap to switch."
                      className={clsx("flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", i.station === "bar" ? "bg-gold-soft" : "bg-sunk")}
                      onClick={async () => {
                        try {
                          await saveItem({ id: i.id, org_id: orgId, name: i.name, price: i.price, station: i.station === "bar" ? "kitchen" : "bar" });
                          void load();
                        } catch (err) {
                          toast.error(errText(err));
                        }
                      }}
                    >
                      {i.station === "bar" ? <Wine className="size-3.5" /> : <ChefHat className="size-3.5" />}
                      {i.station === "bar" ? "Bar" : "Kitchen"}
                    </button>
                    {i.stock != null && (
                      <span className={clsx("rounded-full px-2.5 py-1 text-xs font-semibold", i.stock === 0 ? "bg-danger-soft text-danger" : i.stock <= (i.low_stock_at ?? 5) ? "bg-warn-soft" : "bg-sunk")}>
                        {i.stock === 0 ? "Sold out" : `${i.stock} in stock`}
                      </span>
                    )}
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={i.available}
                        onChange={async (e) => {
                          if (e.target.checked && i.stock === 0) {
                            toast.error(`${i.name} has 0 in stock. Add the delivery in the Stock tab and it comes back on by itself.`);
                            return;
                          }
                          try {
                            await saveItem({ id: i.id, org_id: orgId, name: i.name, price: i.price, available: e.target.checked });
                            void load();
                          } catch (err) {
                            toast.error(errText(err));
                          }
                        }}
                      />
                      Available
                    </label>
                    <Button size="sm" onClick={() => setEdit(i)}>
                      Edit
                    </Button>
                  </li>
                ))}
            </ul>
          </div>
        ))
      )}
      {edit && (
        <ItemDialog
          item={edit}
          orgId={orgId}
          cats={cats}
          currency={venue.currency}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            void load();
          }}
        />
      )}
    </Panel>
  );
}

function ItemDialog({ item, orgId, cats, currency, onClose, onSaved }: { item: Partial<DineItem>; orgId: string; cats: string[]; currency: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    category: item.category || "",
    name: item.name || "",
    description: item.description || "",
    price: item.price != null ? String(item.price) : "",
    photo_url: item.photo_url || "",
    available: item.available ?? true,
    ha_name: item.translations?.ha?.name ?? "",
    ha_desc: item.translations?.ha?.description ?? "",
    pcm_name: item.translations?.pcm?.name ?? "",
    pcm_desc: item.translations?.pcm?.description ?? "",
    track: item.stock != null,
    stock: item.stock != null ? String(item.stock) : "",
    low: String(item.low_stock_at ?? 5),
    station: (item.station ?? (/(drink|cocktail|beer|wine|spirit|soft|juice|water|whisk|shot|mocktail|smoothie|coffee|tea)/i.test(item.category || "") ? "bar" : "kitchen")) as Station,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const canPhotos = planHas(usePlan().plan, "photos");
  const [showLangs, setShowLangs] = useState(!!(f.ha_name || f.pcm_name));
  const photoInput = useRef<HTMLInputElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const price = Math.round(Number(f.price.replace(/[^\d.]/g, "")));
    if (!f.name.trim() || !Number.isFinite(price)) return toast.error("Add a name and a price.");
    setBusy(true);
    try {
      const low = Math.max(0, Math.round(Number(f.low) || 0));
      const id = await saveItem({
        id: item.id,
        org_id: orgId,
        category: f.category.trim() || "Menu",
        name: f.name.trim(),
        description: f.description.trim() || null,
        price,
        photo_url: f.photo_url.trim() || null,
        available: f.available,
        station: f.station,
        low_stock_at: low,
        translations: Object.fromEntries(
          (
            [
              ["ha", f.ha_name, f.ha_desc],
              ["pcm", f.pcm_name, f.pcm_desc],
            ] as const
          )
            .filter(([, n, d]) => n.trim() || d.trim())
            .map(([l, n, d]) => [l, { ...(n.trim() ? { name: n.trim() } : {}), ...(d.trim() ? { description: d.trim() } : {}) }]),
        ),
      });
      // Stock changes go through the server so every change is recorded in the history.
      const want = f.track ? Math.max(0, Math.round(Number(f.stock) || 0)) : null;
      if (id && f.track && (item.stock == null || want !== item.stock)) await stockSet(id, "set", want!, item.stock == null ? "Started counting" : "Changed on the menu");
      if (id && !f.track && item.stock != null) await stockSet(id, "stop");
      onSaved();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={item.id ? "Edit item" : "Add item"}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Section" hint="For example Drinks, Grills, Small chops">
          <Input list="kd-cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
          <datalist id="kd-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Name">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        </Field>
        <Field label={`Price (${currency})`}>
          <Input inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} required />
        </Field>
        <Field label="Description" optional>
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-16" />
        </Field>
        <Field label="Photo" optional hint="Take or choose a photo. It's made small so it loads fast on weak networks.">
          <div className="flex flex-wrap items-center gap-3">
            {f.photo_url ? <img src={f.photo_url} alt="" className="size-20 rounded-xl object-cover" /> : <div className="grid size-20 place-items-center rounded-xl bg-sunk text-mute"><Camera className="size-6" /></div>}
            <div className="flex flex-wrap gap-2">
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setUploading(true);
                  try {
                    const link = await uploadMenuPhoto(orgId, file);
                    setF((x) => ({ ...x, photo_url: link }));
                  } catch (err) {
                    toast.error(errText(err));
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              <Button type="button" size="sm" busy={uploading} disabled={!canPhotos} title={canPhotos ? undefined : "Menu photos are on the Standard plan"} onClick={() => photoInput.current?.click()}>
                <Camera className="size-4" /> {f.photo_url ? "Change photo" : "Add photo"}
              </Button>
              {f.photo_url && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setF({ ...f, photo_url: "" })}>
                  Remove
                </Button>
              )}
            </div>
          </div>
        </Field>
        {!showLangs ? (
          <button type="button" className="flex items-center gap-2 justify-self-start text-sm font-semibold text-gold-deep underline" onClick={() => setShowLangs(true)}>
            <Languages className="size-4" /> Add the Hausa or Pidgin name (optional)
          </button>
        ) : (
          <div className="grid gap-3 rounded-xl bg-sunk p-3">
            <p className="text-sm text-mute">Guests who choose Hausa or Pidgin see these names. Leave empty to show the English name.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Hausa name">
                <Input value={f.ha_name} onChange={(e) => setF({ ...f, ha_name: e.target.value })} placeholder="e.g. Kaza mai yaji" />
              </Field>
              <Field label="Pidgin name">
                <Input value={f.pcm_name} onChange={(e) => setF({ ...f, pcm_name: e.target.value })} placeholder="e.g. Pepper chicken" />
              </Field>
              <Field label="Hausa description" optional>
                <Input value={f.ha_desc} onChange={(e) => setF({ ...f, ha_desc: e.target.value })} />
              </Field>
              <Field label="Pidgin description" optional>
                <Input value={f.pcm_desc} onChange={(e) => setF({ ...f, pcm_desc: e.target.value })} />
              </Field>
            </div>
          </div>
        )}
        <Field label="Made by" hint="Orders for this item go to that screen.">
          <Segmented<Station>
            value={f.station}
            onChange={(v) => setF({ ...f, station: v })}
            options={[
              { value: "kitchen", label: "Kitchen" },
              { value: "bar", label: "Bar" },
            ]}
          />
        </Field>
        <Toggle checked={f.available} onChange={(v) => setF({ ...f, available: v })} label="Available to order" />
        <Toggle
          checked={f.track}
          onChange={(v) => setF({ ...f, track: v })}
          label="Count stock"
          description="Each order takes from the count. At 0 it shows as sold out by itself, and guests see “Only 3 left” when it's low."
        />
        {f.track && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="In stock now">
              <Input inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 24" />
            </Field>
            <Field label="Warn me at" hint="Shows “Running low”">
              <Input inputMode="numeric" value={f.low} onChange={(e) => setF({ ...f, low: e.target.value.replace(/\D/g, "") })} />
            </Field>
          </div>
        )}
        <div className="flex justify-between gap-2">
          {item.id ? (
            <Button
              variant="danger"
              onClick={async () => {
                if (!window.confirm(`Delete ${f.name}?`)) return;
                try {
                  await deleteItem(item.id!);
                  onSaved();
                } catch (err) {
                  toast.error(errText(err));
                }
              }}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" busy={busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ───────── Tables & QR ───────── */

function TablesEditor({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const [tables, setTables] = useState<DineTable[] | null>(null);
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [count, setCount] = useState("10");
  const [prefix, setPrefix] = useState("Table");
  const [single, setSingle] = useState("");
  const load = useCallback(() => listTables(orgId).then(setTables).catch(() => setTables([])), [orgId]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    (async () => {
      const out: Record<string, string> = {};
      for (const t of tables ?? []) out[t.id] = await toDataURL(tableUrl(t.token), { margin: 1, width: 480, errorCorrectionLevel: "M" });
      setQrs(out);
    })();
  }, [tables]);

  const add = async (names: string[]) => {
    try {
      await addTables(orgId, names, tables?.length ?? 0);
      void load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const print = () => {
    const w = window.open("", "_blank");
    if (!w || !tables) return;
    const cards = tables
      .filter((t) => t.active)
      .map(
        (t) => `<div class="c"><p class="v">${esc(venue.display_name)}</p><img src="${qrs[t.id]}" alt=""><p class="t">${esc(t.name)}</p><p class="s">Scan to see the menu, order and pay</p></div>`,
      )
      .join("");
    w.document.write(`<!doctype html><title>Table cards · ${esc(venue.display_name)}</title><style>
      body{margin:0;font-family:Georgia,serif;color:#17131f}.g{display:grid;grid-template-columns:repeat(2,1fr);gap:8mm;padding:10mm}
      .c{border:2px solid ${venue.accent};border-radius:6mm;padding:7mm;text-align:center;break-inside:avoid}
      .v{margin:0 0 3mm;font-size:16pt;font-weight:700}.c img{width:60mm;height:60mm}.t{margin:3mm 0 1mm;font-size:20pt;font-weight:700}
      .s{margin:0;font:11pt Arial,sans-serif;color:#555}@media print{.g{padding:0}}</style><div class="g">${cards}</div><script>setTimeout(()=>print(),400)</script>`);
    w.document.close();
  };

  return (
    <Panel
      title="Tables & QR codes"
      description="Each table has its own code, so orders arrive with the table's name. Print the cards and put one on each table."
      action={
        tables && tables.length > 0 ? (
          <Button variant="primary" onClick={print}>
            <Printer className="size-4" /> Print table cards
          </Button>
        ) : null
      }
    >
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Add several" className="w-24">
          <Input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field label="Named" className="w-36">
          <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        </Field>
        <Button
          onClick={() => {
            const n = Math.min(100, Number(count) || 0);
            const start = (tables?.length ?? 0) + 1;
            if (n > 0) void add(Array.from({ length: n }, (_, i) => `${prefix.trim() || "Table"} ${start + i}`));
          }}
        >
          Add {count || 0}
        </Button>
        <span className="text-mute">or</span>
        <Field label="One table with its own name" className="min-w-48 flex-1">
          <Input value={single} onChange={(e) => setSingle(e.target.value)} placeholder="e.g. VIP 1, Poolside 3" />
        </Field>
        <Button
          onClick={() => {
            if (single.trim()) void add([single.trim()]);
            setSingle("");
          }}
        >
          Add
        </Button>
      </div>
      {!tables ? (
        <p className="text-mute">Loading…</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tables.map((t) => (
            <li key={t.id} className={clsx("rounded-2xl border border-line p-3 text-center", !t.active && "opacity-50")}>
              {qrs[t.id] ? <img src={qrs[t.id]} alt={`QR code for ${t.name}`} className="mx-auto w-32" /> : <div className="mx-auto size-32 rounded bg-sunk" />}
              <input
                className="mt-2 w-full rounded-lg border border-transparent bg-transparent text-center font-semibold hover:border-line focus:border-gold"
                defaultValue={t.name}
                aria-label="Table name"
                onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && void updateTable(t.id, { name: e.target.value.trim() }).then(load)}
              />
              <div className="mt-2 flex justify-center gap-1">
                <a href={tableUrl(t.token)} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="ghost" aria-label={`Open ${t.name} as a guest`}>
                    <Eye className="size-4" />
                  </Button>
                </a>
                <Button
                  size="sm"
                  variant="ghost"
                  title="Make a new code for this table. Use it if a card is copied, stolen or covered with a fake sticker."
                  onClick={() => window.confirm(`Make a new code for ${t.name}? The old card stops working, so print and place the new one.`) && void resetTableCode(t.id).then(load).catch((e) => toast.error(errText(e)))}
                >
                  New code
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void updateTable(t.id, { active: !t.active }).then(load)}>
                  {t.active ? "Hide" : "Show"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${t.name}`}
                  onClick={() => window.confirm(`Delete ${t.name}? Its printed QR code will stop working.`) && void deleteTable(t.id).then(load).catch((e) => toast.error(errText(e)))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/* ───────── Settings ───────── */

function SettingsForm({ orgId, venue, defaultName, onSaved, ownerOnlyLocked }: { orgId: string; venue: DineVenue | null; defaultName: string; onSaved: (v: DineVenue) => void; ownerOnlyLocked?: boolean }) {
  const [f, setF] = useState({
    display_name: venue?.display_name || defaultName,
    tagline: venue?.tagline || "",
    welcome: venue?.welcome || "",
    accent: venue?.accent || "#D4A63A",
    logo_url: venue?.logo_url || "",
    cover_url: venue?.cover_url || "",
    currency: venue?.currency || "₦",
    require_approval: venue?.require_approval ?? true,
    require_open_table: venue?.require_open_table ?? false,
    ask_guest_name: venue?.ask_guest_name ?? true,
    ask_guest_phone: venue?.ask_guest_phone ?? false,
    accepting_orders: venue?.accepting_orders ?? true,
    guest_langs: (venue?.guest_langs ?? ["en", "ha", "pcm"]) as string[],
    welcome_ha: venue?.translations?.ha?.welcome ?? "",
    welcome_pcm: venue?.translations?.pcm?.welcome ?? "",
    accept_alert_min: venue?.accept_alert_min ?? 3,
    serve_alert_min: venue?.serve_alert_min ?? 20,
    bank_name: venue?.bank_name || "",
    account_name: venue?.account_name || "",
    account_number: venue?.account_number || "",
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.display_name.trim()) return toast.error("Add the venue's name.");
    setBusy(true);
    try {
      const { welcome_ha, welcome_pcm, ...rest } = f;
      if (rest.guest_langs.length === 0) rest.guest_langs = ["en"];
      const clean = {
        ...rest,
        translations: {
          ...(welcome_ha.trim() ? { ha: { welcome: welcome_ha.trim() } } : {}),
          ...(welcome_pcm.trim() ? { pcm: { welcome: welcome_pcm.trim() } } : {}),
        },
        display_name: f.display_name.trim(),
        tagline: f.tagline.trim() || null,
        welcome: f.welcome.trim() || null,
        logo_url: f.logo_url.trim() || null,
        cover_url: f.cover_url.trim() || null,
        bank_name: f.bank_name.trim() || null,
        account_name: f.account_name.trim() || null,
        account_number: f.account_number.replace(/\s/g, "") || null,
      };
      await saveVenue({ org_id: orgId, ...clean });
      const v = await getVenue(orgId);
      if (v) onSaved(v);
      toast.success("Saved");
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name guests see">
          <Input value={f.display_name} onChange={(e) => set("display_name", e.target.value)} required />
        </Field>
        <Field label="Short line under the name" optional>
          <Input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="e.g. Drinks · Grills · Good music" />
        </Field>
        <Field label="Welcome message" optional className="sm:col-span-2" hint="A short welcome, today's special or happy hour.">
          <Textarea value={f.welcome} onChange={(e) => set("welcome", e.target.value)} className="min-h-16" />
        </Field>
        <Field label="Logo link" optional>
          <Input value={f.logo_url} onChange={(e) => set("logo_url", e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Cover photo link" optional>
          <Input value={f.cover_url} onChange={(e) => set("cover_url", e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Brand colour">
          <div className="flex items-center gap-2">
            <input type="color" value={f.accent} onChange={(e) => set("accent", e.target.value)} className="h-11 w-14 rounded-lg border border-line" aria-label="Brand colour" />
            <Input value={f.accent} onChange={(e) => set("accent", e.target.value)} className="w-32" />
          </div>
        </Field>
        <Field label="Currency symbol">
          <Input value={f.currency} onChange={(e) => set("currency", e.target.value)} className="w-24" />
        </Field>
      </div>
      <div className="grid gap-3">
        <h3 className="font-display text-lg">How ordering works</h3>
        <Toggle checked={f.accepting_orders} onChange={(v) => set("accepting_orders", v)} label="Take orders from tables" description="Turn off to pause table ordering. Guests can still see the menu." />
        <Toggle checked={f.require_approval} onChange={(v) => set("require_approval", v)} label="Staff accept each new order" description="Safer: stops prank orders. Turn off to send orders straight to preparing." />
        <Toggle checked={f.require_open_table} onChange={(v) => set("require_open_table", v)} label="A waiter opens the table first" description="Guests can only order after staff open their table on the Live screen." />
        <Toggle checked={f.ask_guest_name} onChange={(v) => set("ask_guest_name", v)} label="Ask for the guest's first name (optional for them)" />
        <Toggle checked={f.ask_guest_phone} onChange={(v) => set("ask_guest_phone", v)} label="Ask for a phone number (optional for them)" />
      </div>
      <div className="grid gap-3">
        <h3 className="font-display text-lg">Languages on the guest page</h3>
        <p className="-mt-2 text-sm text-mute">Guests tap their language at the top of the menu. Buttons, order steps and payment are translated. Dish names stay in English unless you add a Hausa or Pidgin name to the item.</p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["en", "English"],
              ["ha", "Hausa"],
              ["pcm", "Pidgin"],
            ] as const
          ).map(([code, label]) => {
            const on = f.guest_langs.includes(code);
            return (
              <button
                key={code}
                type="button"
                aria-pressed={on}
                className={clsx("rounded-full border px-4 py-2 text-sm font-semibold", on ? "border-gold bg-gold-soft" : "border-line text-mute")}
                onClick={() => set("guest_langs", on ? f.guest_langs.filter((x) => x !== code) : [...f.guest_langs, code])}
              >
                {on ? "✓ " : ""}
                {label}
              </button>
            );
          })}
        </div>
        {f.welcome && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Welcome message in Hausa" optional>
              <Textarea value={f.welcome_ha} onChange={(e) => set("welcome_ha", e.target.value)} className="min-h-14" />
            </Field>
            <Field label="Welcome message in Pidgin" optional>
              <Textarea value={f.welcome_pcm} onChange={(e) => set("welcome_pcm", e.target.value)} className="min-h-14" />
            </Field>
          </div>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <h3 className="font-display text-lg sm:col-span-2">Late order reminders</h3>
        <p className="-mt-3 text-sm text-mute sm:col-span-2">If an order takes longer than this, it turns red on the Live screen and staff devices play a reminder. Guests also get a button to ask about it.</p>
        <Field label="Accept a new order within (minutes)">
          <Input type="number" min={1} max={60} value={f.accept_alert_min} onChange={(e) => set("accept_alert_min", Math.min(60, Math.max(1, Number(e.target.value) || 3)))} className="w-28" />
        </Field>
        <Field label="Serve an order within (minutes)">
          <Input type="number" min={5} max={180} value={f.serve_alert_min} onChange={(e) => set("serve_alert_min", Math.min(180, Math.max(5, Number(e.target.value) || 20)))} className="w-28" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <h3 className="font-display text-lg sm:col-span-3">Bank transfer details</h3>
        <p className="-mt-3 text-sm text-mute sm:col-span-3">
          {ownerOnlyLocked ? "Only the owner can change where guests pay. Ask the owner if these are wrong." : "Shown to guests who choose to pay by transfer. Leave empty to hide the transfer option."}
        </p>
        <Field label="Bank">
          <Input value={f.bank_name} disabled={ownerOnlyLocked} onChange={(e) => set("bank_name", e.target.value)} />
        </Field>
        <Field label="Account name">
          <Input value={f.account_name} disabled={ownerOnlyLocked} onChange={(e) => set("account_name", e.target.value)} />
        </Field>
        <Field label="Account number">
          <Input inputMode="numeric" value={f.account_number} disabled={ownerOnlyLocked} onChange={(e) => set("account_number", e.target.value)} />
        </Field>
      </div>
      <div>
        <Button type="submit" variant="primary" busy={busy}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

/* ───────── Sales & reviews ───────── */

type RangeKey = "today" | "yesterday" | "week" | "month" | "custom";
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Date and hour in the venue's own time zone, whatever the viewer's phone or laptop is set to. */
const ymdIn = (tz: string, d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const hourIn = (tz: string, d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d)) % 24;
const timeIn = (tz: string, d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(d);

function Report({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const cur = venue.currency;
  const tz = venue.timezone || "Africa/Lagos";
  // Business day: a night that runs past midnight still counts as the day it started.
  const businessToday = () => ymdIn(tz, new Date(Date.now() - (venue.day_starts ?? 6) * 3600000));
  const urlDay = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("day") : null;
  const [range, setRange] = useState<RangeKey>(urlDay ? "custom" : "today");
  const [from, setFrom] = useState(urlDay ?? businessToday());
  const [to, setTo] = useState(urlDay ?? businessToday());
  const [data, setData] = useState<Awaited<ReturnType<typeof reportData>> | null>(null);
  const [reviews, setReviews] = useState<DineVisit[]>([]);
  const [win, setWin] = useState<{ from: string; to: string } | null>(null);

  const days = useMemo(() => {
    const t = businessToday();
    const back = (n: number) => ymd(new Date(new Date(`${t}T12:00:00`).getTime() - n * 86400000));
    if (range === "today") return [t, t];
    if (range === "yesterday") return [back(1), back(1)];
    if (range === "week") return [back(6), t];
    if (range === "month") return [`${t.slice(0, 8)}01`, t];
    return from <= to ? [from, to] : [to, from];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, from, to, venue.day_starts]);

  useEffect(() => {
    let alive = true;
    setData(null);
    void (async () => {
      try {
        const one = (x: unknown) => (Array.isArray(x) ? x[0] : x) as { from_ts: string; to_ts: string };
        const a = one(await dayWindow(orgId, days[0]!));
        const b = one(await dayWindow(orgId, days[1]!));
        const d = await reportData(orgId, a.from_ts, b.to_ts);
        if (alive) {
          setWin({ from: a.from_ts, to: b.to_ts });
          setData(d);
        }
      } catch (e) {
        toast.error(errText(e));
      }
    })();
    recentReviews(orgId).then(setReviews).catch(() => setReviews([]));
    return () => {
      alive = false;
    };
  }, [orgId, days]);

  const r = useMemo(() => {
    if (!data) return null;
    const good = data.orders.filter((o) => o.status !== "rejected");
    const rejected = data.orders.filter((o) => o.status === "rejected");
    const itemById = new Map(data.items.map((i) => [i.id, i]));
    const tableName = (id: string) => data.tables.find((t) => t.id === id)?.name ?? "Table";
    const gross = good.reduce((n, o) => n + o.total, 0);
    const discounts = data.visits.reduce((n, v) => n + (v.discount ?? 0), 0);
    const sales = gross - discounts;
    const billVisits = data.visits.filter((v) => good.some((o) => o.visit_id === v.id));
    const netOf = (v: DineVisit) => Math.max(0, good.filter((o) => o.visit_id === v.id).reduce((n, o) => n + o.total, 0) - (v.discount ?? 0));
    // Money in, by how it was paid
    const byMethod: Record<string, number> = { pos: 0, transfer: 0, cash: 0 };
    for (const p of data.payments) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount;
    for (const v of billVisits)
      if (v.payment === "paid" && !data.payments.some((p) => p.visit_id === v.id)) byMethod[v.paid_method && v.paid_method !== "split" ? v.paid_method : "pos"]! += netOf(v);
    const paidIn = Object.values(byMethod).reduce((n, x) => n + x, 0);
    const unpaid = billVisits
      .filter((v) => v.payment !== "paid")
      .map((v) => ({ v, left: Math.max(0, netOf(v) - (v.paid_amount ?? 0)), table: tableName(v.table_id) }))
      .filter((x) => x.left > 0);
    // Items
    const lines = new Map<string, { name: string; qty: number; value: number; station: string; category: string }>();
    let ranOut = 0;
    for (const o of good)
      for (const l of o.items) {
        if (l.unavailable) {
          ranOut++;
          continue;
        }
        const it = itemById.get(l.id);
        const row = lines.get(l.id) ?? { name: it?.name ?? l.name, qty: 0, value: 0, station: it?.station ?? "kitchen", category: it?.category ?? "" };
        row.qty += l.qty;
        row.value += l.qty * l.price;
        lines.set(l.id, row);
      }
    const sellers = [...lines.values()].sort((a, b) => b.value - a.value);
    const slow = data.items.filter((i) => i.available && !lines.has(i.id)).map((i) => i.name);
    const kitchen = sellers.filter((x) => x.station !== "bar").reduce((n, x) => n + x.value, 0);
    const bar = sellers.filter((x) => x.station === "bar").reduce((n, x) => n + x.value, 0);
    // Busy hours (local time of order)
    const hours = Array.from({ length: 24 }, () => 0);
    for (const o of good) hours[hourIn(tz, new Date(o.created_at))]!++;
    // Sales by business day
    const byDay = new Map<string, number>();
    for (const o of good) {
      const d = ymdIn(tz, new Date(new Date(o.created_at).getTime() - (venue.day_starts ?? 6) * 3600000));
      byDay.set(d, (byDay.get(d) ?? 0) + o.total);
    }
    // Speed
    const readyMins = good
      .map((o) => {
        const times = Object.values(o.station_done ?? {}).filter(Boolean) as string[];
        if (!times.length) return null;
        return (Math.max(...times.map((t) => new Date(t).getTime())) - new Date(o.created_at).getTime()) / 60000;
      })
      .filter((x): x is number => x !== null && x >= 0 && x < 240);
    const servedMins = good
      .filter((o) => o.status === "served")
      .map((o) => (new Date(o.updated_at).getTime() - new Date(o.created_at).getTime()) / 60000)
      .filter((x) => x >= 0 && x < 240);
    const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : null);
    // Waiters: how fast they answer calls
    const staff = new Map<string, { calls: number; mins: number[] }>();
    for (const c of data.calls)
      if (c.claimed_by) {
        const row = staff.get(c.claimed_by) ?? { calls: 0, mins: [] };
        row.calls++;
        if (c.claimed_at) row.mins.push((new Date(c.claimed_at).getTime() - new Date(c.created_at).getTime()) / 60000);
        staff.set(c.claimed_by, row);
      }
    const unanswered = data.calls.filter((c) => !c.claimed_by && c.kind === "waiter").length;
    const rated = data.visits.filter((v) => v.rating);
    const rating = rated.length ? (rated.reduce((n, v) => n + (v.rating ?? 0), 0) / rated.length).toFixed(1) : null;
    const missing = data.stock.filter((m) => m.change < 0).reduce((n, m) => n - m.change * (itemById.get(m.item_id)?.price ?? 0), 0);
    const pointsUsed = data.visits.reduce((n, v) => n + (v.points_discount ?? 0), 0);
    return {
      good, rejected, gross, discounts, sales, bills: billVisits.length, avgBill: billVisits.length ? Math.round(sales / billVisits.length) : 0,
      byMethod, paidIn, unpaid, sellers, slow, kitchen, bar, hours, byDay, ready: avg(readyMins), served: avg(servedMins),
      staff: [...staff.entries()].map(([name, x]) => ({ name, calls: x.calls, mins: avg(x.mins) })).sort((a, b) => b.calls - a.calls),
      unanswered, rating, ratings: rated.length, missing, pointsUsed, ranOut,
      rejectedValue: rejected.reduce((n, o) => n + o.total, 0),
    };
  }, [data, venue.day_starts, tz]);

  const label = days[0] === days[1] ? new Date(`${days[0]}T12:00:00`).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) : `${new Date(`${days[0]}T12:00:00`).toLocaleDateString([], { day: "numeric", month: "short" })} – ${new Date(`${days[1]}T12:00:00`).toLocaleDateString([], { day: "numeric", month: "short" })}`;
  const summaryText = r
    ? [
        `${venue.display_name} · ${label}`,
        `Sales: ${money(r.sales, cur)} from ${r.bills} bill${r.bills === 1 ? "" : "s"}${r.bills > 1 ? ` (avg ${money(r.avgBill, cur)})` : ""}`,
        `POS ${money(r.byMethod.pos ?? 0, cur)} · Transfer ${money(r.byMethod.transfer ?? 0, cur)} · Cash ${money(r.byMethod.cash ?? 0, cur)}`,
        r.unpaid.length ? `Unpaid: ${money(r.unpaid.reduce((n, x) => n + x.left, 0), cur)} (${r.unpaid.map((x) => x.table).join(", ")})` : "All bills paid",
        r.discounts ? `Discounts and points: ${money(r.discounts, cur)}` : "",
        r.sellers[0] ? `Best sellers: ${r.sellers.slice(0, 3).map((x) => `${x.name} (${x.qty})`).join(", ")}` : "",
        r.rating ? `Rating: ${r.rating}★ from ${r.ratings}` : "",
        r.missing ? `Missing stock: ${money(r.missing, cur)}` : "",
        "— King Codes table ordering",
      ]
        .filter(Boolean)
        .join("\n")
    : "";
  const downloadCsv = () => {
    if (!data) return;
    const tableName = (id: string) => data.tables.find((t) => t.id === id)?.name ?? "";
    const rows = [["Date", "Time", "Table", "Item", "Qty", "Price", "Line total", "Order status"]];
    for (const o of data.orders)
      for (const l of o.items) {
        const d = new Date(o.created_at);
        rows.push([ymdIn(tz, d), timeIn(tz, d), tableName(o.table_id), l.name, String(l.qty), String(l.price), String(l.unavailable ? 0 : l.qty * l.price), l.unavailable ? "ran out" : o.status]);
      }
    const csv = rows.map((row) => row.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    a.download = `${venue.display_name.replace(/[^\w]+/g, "-")}-orders-${days[0]}${days[1] !== days[0] ? `-to-${days[1]}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const maxHour = r ? Math.max(1, ...r.hours) : 1;
  const busiest = r ? r.hours.indexOf(Math.max(...r.hours)) : 0;
  const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  const dayRows = r ? [...r.byDay.entries()].sort() : [];
  const maxDay = Math.max(1, ...dayRows.map(([, v]) => v));
  const rated = reviews.filter((x) => x.rating);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented<RangeKey>
          value={range}
          onChange={setRange}
          options={[
            { value: "today", label: "Today" },
            { value: "yesterday", label: "Yesterday" },
            { value: "week", label: "7 days" },
            { value: "month", label: "This month" },
            { value: "custom", label: "Pick dates" },
          ]}
        />
        {range === "custom" && (
          <>
            <Field label="From" className="w-40">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To" className="w-40">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <a className={clsx("inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2 text-sm font-semibold text-white", !r && "pointer-events-none opacity-50")} href={`https://wa.me/?text=${encodeURIComponent(summaryText)}`} target="_blank" rel="noreferrer">
            Send on WhatsApp
          </a>
          <Button size="sm" disabled={!r} onClick={() => void navigator.clipboard?.writeText(summaryText).then(() => toast.success("Summary copied"))}>
            <Copy className="size-4" /> Copy
          </Button>
          <Button size="sm" variant="ghost" disabled={!data} onClick={downloadCsv}>
            Download (Excel)
          </Button>
        </div>
      </div>
      <p className="-mt-3 text-sm text-mute">
        {label}
        {win ? ` · business day starts ${hourLabel(venue.day_starts ?? 6)}` : ""}
      </p>

      {!r ? (
        <p className="text-mute">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Sales" value={money(r.sales, cur)} sub={r.discounts ? `after ${money(r.discounts, cur)} discounts` : undefined} />
            <Stat label="Bills" value={r.bills} sub={r.bills ? `average ${money(r.avgBill, cur)}` : undefined} />
            <Stat label="Money in" value={money(r.paidIn, cur)} tone={r.unpaid.length ? undefined : "ok"} />
            <Stat label="Unpaid" value={money(r.unpaid.reduce((n, x) => n + x.left, 0), cur)} tone={r.unpaid.length ? "danger" : undefined} sub={r.unpaid.length ? `${r.unpaid.length} bill${r.unpaid.length === 1 ? "" : "s"}` : "none"} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Money in by payment" description="Check these against your POS slips, bank app and cash drawer.">
              <ul className="grid gap-3">
                {(["pos", "transfer", "cash"] as const).map((m) => (
                  <li key={m}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{METHOD_LABEL[m]}</span>
                      <b>{money(r.byMethod[m] ?? 0, cur)}</b>
                    </div>
                    <div className="h-2.5 rounded-full bg-sunk">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${r.paidIn ? ((r.byMethod[m] ?? 0) / r.paidIn) * 100 : 0}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              {r.unpaid.length > 0 && (
                <div className="mt-4 rounded-xl bg-danger-soft p-3 text-sm">
                  <b>Not fully paid:</b> {r.unpaid.map((x) => `${x.table} (${money(x.left, cur)})`).join(", ")}
                </div>
              )}
            </Panel>

            <Panel title="Busiest hours" description={r.good.length ? `Most orders around ${hourLabel(busiest)}.` : "No orders yet."}>
              <div className="flex h-36 items-end gap-[3px]" role="img" aria-label="Orders by hour of the day">
                {r.hours.map((n, h) => (
                  <div key={h} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${hourLabel(h)}: ${n} orders`}>
                    <div className={clsx("w-full rounded-t", h === busiest && n ? "bg-gold" : "bg-gold/40")} style={{ height: `${(n / maxHour) * 100}%`, minHeight: n ? 3 : 0 }} />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-mute">
                <span>12am</span>
                <span>6am</span>
                <span>12pm</span>
                <span>6pm</span>
                <span>11pm</span>
              </div>
            </Panel>
          </div>

          {dayRows.length > 1 && (
            <Panel title="Sales by day">
              <ul className="grid gap-2">
                {dayRows.map(([d, v]) => (
                  <li key={d} className="grid grid-cols-[90px_1fr_110px] items-center gap-3 text-sm">
                    <span className="text-mute">{new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: "short", day: "numeric" })}</span>
                    <div className="h-3 rounded-full bg-sunk">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${(v / maxDay) * 100}%` }} />
                    </div>
                    <b className="text-right">{money(v, cur)}</b>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Best sellers" description={r.kitchen + r.bar ? `Kitchen ${money(r.kitchen, cur)} · Bar ${money(r.bar, cur)}` : undefined}>
              {r.sellers.length === 0 ? (
                <p className="text-mute">No orders in this period.</p>
              ) : (
                <ol className="grid gap-1.5">
                  {r.sellers.slice(0, 10).map((x, i) => (
                    <li key={x.name} className="flex items-center gap-3 text-sm">
                      <span className="w-5 text-mute">{i + 1}</span>
                      <span className="flex-1">{x.name}</span>
                      <span className="text-mute">{x.qty}×</span>
                      <b className="w-24 text-right">{money(x.value, cur)}</b>
                    </li>
                  ))}
                </ol>
              )}
              {r.slow.length > 0 && r.good.length > 0 && (
                <p className="mt-4 text-sm text-mute">
                  <b className="text-ink">Didn't sell:</b> {r.slow.slice(0, 12).join(", ")}
                  {r.slow.length > 12 ? ` and ${r.slow.length - 12} more` : ""}
                </p>
              )}
            </Panel>

            <Panel title="Service">
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-sunk p-3">
                  <dt className="text-xs text-mute">Order to ready (kitchen/bar)</dt>
                  <dd className="font-display text-xl">{r.ready != null ? `${r.ready} min` : "–"}</dd>
                </div>
                <div className="rounded-xl bg-sunk p-3">
                  <dt className="text-xs text-mute">Order to served</dt>
                  <dd className="font-display text-xl">{r.served != null ? `${r.served} min` : "–"}</dd>
                </div>
                <div className="rounded-xl bg-sunk p-3">
                  <dt className="text-xs text-mute">Rating</dt>
                  <dd className="font-display text-xl">{r.rating ? `${r.rating}★` : "–"}</dd>
                  <dd className="text-xs text-mute">{r.ratings} ratings</dd>
                </div>
                <div className="rounded-xl bg-sunk p-3">
                  <dt className="text-xs text-mute">Rejected · ran out</dt>
                  <dd className="font-display text-xl">
                    {r.rejected.length} · {r.ranOut}
                  </dd>
                  {r.rejectedValue > 0 && <dd className="text-xs text-mute">{money(r.rejectedValue, cur)} rejected</dd>}
                </div>
              </dl>
              {r.staff.length > 0 && (
                <div className="mt-4">
                  <h4 className="mb-2 text-sm font-semibold">Waiters answering calls</h4>
                  <ul className="grid gap-1 text-sm">
                    {r.staff.map((w) => (
                      <li key={w.name} className="flex justify-between">
                        <span>{w.name}</span>
                        <span>
                          {w.calls} call{w.calls === 1 ? "" : "s"} · {w.mins != null ? `answers in ${w.mins < 1 ? "under 1" : w.mins} min` : "–"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.unanswered > 0 && <p className="mt-2 text-sm text-mute">{r.unanswered} waiter call{r.unanswered === 1 ? " was" : "s were"} handled on the main screen.</p>}
              {(r.pointsUsed > 0 || r.missing > 0) && (
                <p className="mt-3 text-sm">
                  {r.pointsUsed > 0 && <span>Points used: {money(r.pointsUsed, cur)}. </span>}
                  {r.missing > 0 && <span className="text-danger">Missing stock: {money(r.missing, cur)}.</span>}
                </p>
              )}
            </Panel>
          </div>
        </>
      )}

      <OwnerAlerts orgId={orgId} venue={venue} />

      <Panel title="Recent reviews">
        {rated.length === 0 ? (
          <p className="text-mute">No reviews yet. Guests can rate the service after paying.</p>
        ) : (
          <ul className="grid gap-3">
            {rated.map((x) => (
              <li key={x.id} className="rounded-xl bg-sunk p-3">
                <span className="flex items-center gap-1 text-gold-deep" aria-label={`${x.rating} stars`}>
                  {Array.from({ length: x.rating ?? 0 }, (_, i) => (
                    <Star key={i} className="size-4 fill-current" />
                  ))}
                  <span className="ml-2 text-xs text-mute">{new Date(x.opened_at).toLocaleDateString()}</span>
                </span>
                {x.review ? <p className="mt-1">{x.review}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** End-of-day summary on the owner's phone (free push notification), and when the business day starts. */
function OwnerAlerts({ orgId, venue }: { orgId: string; venue: DineVenue }) {
  const [devices, setDevices] = useState<OwnerDevice[] | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ summary_on: venue.summary_on ?? true, summary_time: (venue.summary_time ?? "02:30").slice(0, 5), day_starts: String(venue.day_starts ?? 6) });
  const load = useCallback(() => {
    listOwnerDevices(orgId).then(setDevices).catch(() => setDevices([]));
    void navigator.serviceWorker?.getRegistration().then((reg) => reg?.pushManager.getSubscription()).then((sub) => setMine(sub?.endpoint ?? null)).catch(() => setMine(null));
  }, [orgId]);
  useEffect(load, [load]);
  const thisPhoneOn = !!devices?.some((d) => d.push.endpoint === mine);
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  const turnOn = async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notifications are blocked for this site. Allow them in your browser settings, then try again.");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const pub = await pushPublicKey();
      if (!pub) throw new Error("Alerts aren't ready on the server yet. Try again in a minute.");
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pub) }));
      const ua = navigator.userAgent;
      const label = /iphone|ipad/i.test(ua) ? "iPhone" : /android/i.test(ua) ? "Android phone" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows computer" : "This device";
      await addOwnerDevice(orgId, sub.toJSON(), label);
      toast.success("Alerts are on for this device");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const saveTimes = async () => {
    try {
      await saveVenue({ org_id: orgId, display_name: venue.display_name, summary_on: f.summary_on, summary_time: f.summary_time, day_starts: Math.min(12, Math.max(0, Number(f.day_starts) || 0)) });
      toast.success("Saved");
    } catch (e) {
      toast.error(errText(e));
    }
  };
  return (
    <Panel title="End-of-day summary on your phone" description="Free. At closing time your phone gets the day's sales, money in by POS, transfer and cash, unpaid bills and best seller. Tap it to see the full report and send it on WhatsApp.">
      <div className="grid gap-4">
        {!supported ? (
          <Notice tone="warn">This browser can't show alerts. Open King Codes in Chrome on your phone, or add it to your Home Screen on iPhone.</Notice>
        ) : thisPhoneOn ? (
          <Notice tone="ok">
            Alerts are on for this device. You'll also get a warning if anyone changes the bank details guests pay into.{" "}
            <button type="button" className="font-semibold underline" onClick={() => void sendTestSummary(orgId).then(() => toast.success("Sent. It should arrive in a few seconds.")).catch((e) => toast.error(errText(e)))}>
              Send me today's summary now
            </button>
          </Notice>
        ) : (
          <div>
            <Button variant="primary" busy={busy} onClick={() => void turnOn()}>
              <BellRing className="size-4" /> Turn on alerts on this device
            </Button>
          </div>
        )}
        {devices && devices.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 p-3">
                <span>
                  {d.label ?? "Device"}
                  {d.push.endpoint === mine ? " (this one)" : ""} · added {new Date(d.created_at).toLocaleDateString()}
                </span>
                <Button size="sm" variant="ghost" onClick={() => void removeOwnerDevice(d.id).then(load)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Toggle checked={f.summary_on} onChange={(v) => setF({ ...f, summary_on: v })} label="Send the daily summary" />
          <Field label="Send it at" hint="After you close. 2:30am counts as the night before.">
            <Input type="time" value={f.summary_time} onChange={(e) => setF({ ...f, summary_time: e.target.value })} />
          </Field>
          <Field label="Business day starts at" hint="Orders after midnight count for the day before, until this hour.">
            <Select value={f.day_starts} onChange={(e) => setF({ ...f, day_starts: e.target.value })}>
              {Array.from({ length: 13 }, (_, h) => (
                <option key={h} value={h}>
                  {h === 0 ? "Midnight" : `${h}:00 am`}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div>
          <Button size="sm" onClick={() => void saveTimes()}>
            Save times
          </Button>
        </div>
      </div>
    </Panel>
  );
}
