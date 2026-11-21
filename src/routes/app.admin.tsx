import { createFileRoute, Link } from "@tanstack/react-router";
import clsx from "clsx";
import { RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Empty, Field, Input, Notice, PageHeader, Panel, Select, Spinner, Stat, Textarea, Toggle } from "@/components/ui";
import {
  adminGetOverview,
  adminReviewPayment,
  adminSetSubscription,
  adminUpdateBilling,
  adminUpdateTicket,
  type KCAdminOverview,
  type KCSupportTicket,
  type Plan,
} from "@/lib/api/account";
import { naira, useApp } from "@/lib/app-state";
import { adminTraffic, type Traffic } from "@/lib/api/traffic";
import {
  adminCreateSponsor,
  adminDeleteSponsor,
  adminListSponsorRequests,
  adminListSponsors,
  adminSetSponsorRequest,
  adminUpdateAdSettings,
  adminUpdateSponsor,
  getAdSettings,
  type AdSettings,
  type Sponsor,
  type SponsorRequest,
} from "@/lib/api/sponsors";

export const Route = createFileRoute("/app/admin")({ component: AdminPage });

type Section = "overview" | "users" | "payments" | "support" | "sponsors" | "billing";

function AdminPage() {
  const { isAdmin, ready } = useApp();
  const [data, setData] = useState<KCAdminOverview | null>(null);
  const [section, setSection] = useState<Section>("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setData(await adminGetOverview());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load admin data.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin, load]);

  if (ready && !isAdmin) {
    return (
      <Empty title="Administrators only" action={<Link to="/app"><Button>Back to Create</Button></Link>}>
        This area is for the King Codes owner.
      </Empty>
    );
  }

  const pending = data?.payments.filter((p) => p.status === "pending").length ?? 0;
  const openTickets = data?.tickets.filter((t) => t.status !== "resolved").length ?? 0;

  return (
    <div>
      <PageHeader
        title="Admin"
        description="Users, plans, payments and support. Every action is checked again on the server."
        action={
          <Button size="sm" busy={busy} onClick={() => void load()}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
        }
      />
      <div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex min-w-max gap-1.5">
          {(
            [
              ["overview", "Overview"],
              ["users", "Users"],
              ["payments", `Payments${pending ? ` (${pending})` : ""}`],
              ["support", `Support${openTickets ? ` (${openTickets})` : ""}`],
              ["sponsors", "Sponsors"],
              ["billing", "Prices & bank"],
            ] as [Section, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={section === value}
              onClick={() => setSection(value)}
              className={clsx("min-h-10 rounded-full px-4 text-sm font-semibold", section === value ? "bg-ink text-paper" : "bg-card text-mute shadow-card hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {!data ? (
        busy ? <Spinner /> : null
      ) : section === "overview" ? (
        <Overview data={data} />
      ) : section === "users" ? (
        <Users data={data} reload={load} />
      ) : section === "payments" ? (
        <Payments data={data} reload={load} />
      ) : section === "support" ? (
        <Support data={data} reload={load} />
      ) : section === "sponsors" ? (
        <Sponsors />
      ) : (
        <Billing />
      )}
    </div>
  );
}

function Overview({ data }: { data: KCAdminOverview }) {
  const count = (plan: string) => data.users.filter((u) => u.subscription.plan === plan && u.subscription.status === "active").length;
  const week = data.users.filter((u) => Date.now() - new Date(u.created_at).getTime() < 7 * 86400000).length;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Accounts" value={data.total_users} sub={`${week} joined this week`} />
        <Stat label="Active Pro" value={count("pro")} />
        <Stat label="Active Business" value={count("business")} />
        <Stat label="Pending payments" value={data.payments.filter((p) => p.status === "pending").length} />
      </div>
      <TrafficPanel />
    </div>
  );
}

function TrafficPanel() {
  const [t, setT] = useState<Traffic | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    adminTraffic()
      .then(setT)
      .catch((e) => setError(e instanceof Error && /king_codes_admin_traffic|schema cache/i.test(e.message) ? "Visitor counts start once the latest database update is applied." : e instanceof Error ? e.message : "Couldn't load visitor counts."));
  }, []);
  const series = t?.series ?? [];
  const max = Math.max(1, ...series.map((d) => d.visitors));
  return (
    <Panel title="Visitors and sign-ups">
      {error ? (
        <p className="text-sm text-mute">{error}</p>
      ) : !t ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visitors today" value={t.visitors_today} sub={`${t.views_today} page views`} />
            <Stat label="Visitors, 7 days" value={t.visitors_7d} sub={`${t.views_7d} page views`} />
            <Stat label="Visitors, 30 days" value={t.visitors_30d} sub={`${t.views_30d} page views`} />
            <Stat label="Sign-ups" value={t.signups_today} sub={`today · ${t.signups_7d} in 7 days · ${t.signups_30d} in 30`} />
          </div>
          <div className="mt-5 flex h-36 items-end gap-1" role="img" aria-label="Visitors per day for the last 14 days">
            {series.map((d) => (
              <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.visitors} visitors, ${d.views} views, ${d.signups} sign-ups`}>
                <span className="text-[10px] font-semibold text-mute">{d.visitors || ""}</span>
                <span className="w-full max-w-7 rounded-t-md bg-ink" style={{ height: `${Math.max(3, (d.visitors / max) * 100)}%` }} />
                <span className="hidden text-[10px] text-mute sm:block">{new Date(`${d.day}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</span>
                {d.signups ? <span className="text-[10px] font-bold text-ok">+{d.signups}</span> : <span className="text-[10px]">&nbsp;</span>}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-mute">Visitors are counted once per browser per day (Lagos time) on the King Codes site, not on customers' scan pages. “+N” is new accounts that day.</p>
        </>
      )}
    </Panel>
  );
}

function Users({ data, reload }: { data: KCAdminOverview; reload: () => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("30");
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.users.filter((u) => !q || `${u.email} ${u.display_name}`.toLowerCase().includes(q));
  }, [data, query]);

  async function set(userId: string, plan: Plan, status: "free" | "active" | "expired") {
    try {
      await adminSetSubscription(userId, plan, status, Number(days) || 30);
      toast.success("Plan updated.");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update the plan.");
    }
  }

  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
          <Input aria-label="Search users" placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
        <Field label="Activate for (days)" className="w-40">
          <Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        </Field>
      </div>
      <ul className="divide-y divide-line">
        {list.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{u.display_name || u.email}</p>
              <p className="truncate text-xs text-mute">
                {u.email} · joined {new Date(u.created_at).toLocaleDateString("en-NG")}
                {u.role === "admin" ? " · admin" : ""}
              </p>
              <p className="text-xs text-mute">
                {u.subscription.plan} · {u.subscription.status}
                {u.subscription.expires_at ? ` · until ${new Date(u.subscription.expires_at).toLocaleDateString("en-NG")}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" onClick={() => void set(u.id, "pro", "active")}>
                Pro
              </Button>
              <Button size="sm" onClick={() => void set(u.id, "business", "active")}>
                Business
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void set(u.id, "free", "free")}>
                Free
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Payments({ data, reload }: { data: KCAdminOverview; reload: () => Promise<void> }) {
  const email = (id: string) => data.users.find((u) => u.id === id)?.email || id.slice(0, 8);
  if (!data.payments.length) return <Empty title="No payment requests yet" />;
  return (
    <ul className="space-y-3">
      {data.payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-[20px] bg-card p-4 shadow-card">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">
              {p.plan.toUpperCase()} · {p.billing_period} · {naira(Number(p.amount))}
            </p>
            <p className="text-sm text-mute">
              {email(p.user_id)} · ref {p.payment_reference} · {new Date(p.created_at).toLocaleString("en-NG")}
            </p>
          </div>
          {p.status === "pending" ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={async () => {
                  if (!window.confirm("Confirm you've seen this money arrive in the bank account.")) return;
                  try {
                    await adminReviewPayment(p.id, "approved");
                    toast.success("Approved and activated.");
                    await reload();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't approve.");
                  }
                }}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  try {
                    await adminReviewPayment(p.id, "rejected");
                    await reload();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't reject.");
                  }
                }}
              >
                Reject
              </Button>
            </div>
          ) : (
            <span className={clsx("rounded-full px-3 py-1 text-xs font-semibold", p.status === "approved" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>{p.status}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Support({ data, reload }: { data: KCAdminOverview; reload: () => Promise<void> }) {
  const email = (id: string) => data.users.find((u) => u.id === id)?.email || "Unknown user";
  if (!data.tickets.length) return <Empty title="No support messages" />;
  return (
    <ul className="space-y-3">
      {data.tickets.map((t) => (
        <Ticket key={t.id} ticket={t} from={email(t.user_id)} reload={reload} />
      ))}
    </ul>
  );
}

function Ticket({ ticket, from, reload }: { ticket: KCSupportTicket; from: string; reload: () => Promise<void> }) {
  const [status, setStatus] = useState(ticket.status);
  const [note, setNote] = useState(ticket.admin_note || "");
  return (
    <li className="rounded-[20px] bg-card p-4 shadow-card">
      <p className="font-semibold text-ink">{ticket.subject}</p>
      <p className="text-xs text-mute">
        {from} · {new Date(ticket.created_at).toLocaleString("en-NG")}
      </p>
      <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{ticket.message}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-start">
        <Select value={status} onChange={(e) => setStatus(e.target.value as KCSupportTicket["status"])} aria-label="Status">
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
        </Select>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1} placeholder="Internal note" className="!min-h-11" />
        <Button
          onClick={async () => {
            try {
              await adminUpdateTicket(ticket.id, status, note);
              toast.success("Updated.");
              await reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Couldn't update.");
            }
          }}
        >
          Save
        </Button>
      </div>
    </li>
  );
}

function Billing() {
  const { prices } = useApp();
  const [form, setForm] = useState({
    pro_monthly_ngn: prices.pro_monthly_ngn,
    pro_yearly_ngn: prices.pro_yearly_ngn,
    business_monthly_ngn: prices.business_monthly_ngn,
    business_yearly_ngn: prices.business_yearly_ngn,
    payment_enabled: prices.payment_enabled,
    bank_name: prices.bank_name || "",
    account_name: prices.account_name || "",
    account_number: prices.account_number || "",
  });
  const [busy, setBusy] = useState(false);
  const num = (k: keyof typeof form, label: string) => (
    <Field label={label}>
      <Input inputMode="numeric" value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
    </Field>
  );
  return (
    <Panel title="Prices and bank details" description="Shown to customers on the Plan page. Payments are confirmed manually.">
      <div className="grid gap-4 sm:grid-cols-2">
        {num("pro_monthly_ngn", "Pro monthly (₦)")}
        {num("pro_yearly_ngn", "Pro yearly (₦)")}
        {num("business_monthly_ngn", "Business monthly (₦)")}
        {num("business_yearly_ngn", "Business yearly (₦)")}
        <Field label="Bank">
          <Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} />
        </Field>
        <Field label="Account name">
          <Input value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} />
        </Field>
        <Field label="Account number">
          <Input inputMode="numeric" value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value.replace(/\D/g, "").slice(0, 10) })} />
        </Field>
      </div>
      <div className="mt-5">
        <Toggle
          checked={form.payment_enabled}
          onChange={(v) => setForm({ ...form, payment_enabled: v })}
          label="Accept payments"
          description="Only turn this on after the security checks in the release notes have passed."
        />
      </div>
      <Button
        className="mt-5"
        variant="primary"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await adminUpdateBilling(form);
            toast.success("Saved. Reload to see the new prices everywhere.");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Couldn't save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Save
      </Button>
    </Panel>
  );
}

function Sponsors() {
  const [list, setList] = useState<Sponsor[]>([]);
  const [requests, setRequests] = useState<SponsorRequest[]>([]);
  const [settings, setSettings] = useState<AdSettings | null>(null);
  const empty = { title: "", body: "", cta: "Learn more", image_url: "", link_url: "https://", weeks: 1 };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, r, a] = await Promise.all([adminListSponsors(), adminListSponsorRequests(), getAdSettings()]);
      setList(s ?? []);
      setRequests(r ?? []);
      setSettings(a);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load sponsors.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const live = (s: Sponsor) => s.active && new Date(s.starts_at) <= new Date() && new Date(s.ends_at) > new Date();

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!/^https?:\/\/.+/.test(form.link_url)) return toast.error("Enter a full link starting with https://");
    if (form.image_url && !/^https:\/\//.test(form.image_url)) return toast.error("Image link must start with https://");
    setBusy(true);
    try {
      await adminCreateSponsor({
        title: form.title.trim(),
        body: form.body.trim() || null,
        cta: form.cta.trim() || "Learn more",
        image_url: form.image_url.trim() || null,
        link_url: form.link_url.trim(),
        ends_at: new Date(Date.now() + form.weeks * 7 * 86400000).toISOString(),
      });
      setForm(empty);
      toast.success("Sponsor is live.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't publish.");
    } finally {
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast.success(done);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  const pending = requests.filter((r) => r.status === "pending");

  return (
    <div className="space-y-5">
      <Panel title={`Placement requests${pending.length ? ` (${pending.length})` : ""}`} description="Businesses that paid for a sponsored card on the Advertise page. Check the transfer in your bank app, then create their card below.">
        {requests.length === 0 ? (
          <p className="text-sm text-mute">No requests yet. Share {typeof window !== "undefined" ? window.location.origin : ""}/advertise with businesses.</p>
        ) : (
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{r.business_name} · {naira(r.amount)} for {r.weeks} {r.weeks === 1 ? "week" : "weeks"}</p>
                  <p className="text-sm text-mute">{r.contact} · <a className="underline" href={r.link_url.startsWith("http") ? r.link_url : `https://${r.link_url}`} target="_blank" rel="noreferrer">{r.link_url}</a></p>
                  <p className="text-sm text-mute">Ref: <span className="font-mono">{r.payment_reference}</span> · {new Date(r.created_at).toLocaleString("en-NG")}</p>
                  {r.message ? <p className="mt-1 text-sm">{r.message}</p> : null}
                </div>
                {r.status === "pending" ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="gold"
                      onClick={() => {
                        setForm({ ...empty, title: r.business_name, link_url: r.link_url.startsWith("http") ? r.link_url : `https://${r.link_url}`, body: r.message?.slice(0, 200) ?? "", weeks: r.weeks });
                        void act(() => adminSetSponsorRequest(r.id, "approved"), "Approved. Check the card details below and publish.");
                      }}
                    >
                      Approve
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void act(() => adminSetSponsorRequest(r.id, "rejected"), "Rejected.")}>Reject</Button>
                  </div>
                ) : (
                  <span className={clsx("rounded-full px-2.5 py-1 text-xs font-bold", r.status === "approved" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>{r.status}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="New sponsored card" description="Shows on the home page and at the bottom of app screens for free-plan users.">
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <Field label="Headline"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={80} required /></Field>
          <Field label="Button text"><Input value={form.cta} onChange={(e) => setForm({ ...form, cta: e.target.value })} maxLength={30} /></Field>
          <Field label="Message" className="sm:col-span-2" optional><Input value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={200} /></Field>
          <Field label="Link (website or https://wa.me/…)"><Input value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} required /></Field>
          <Field label="Logo or image link" optional><Input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://…" /></Field>
          <Field label="Run for (weeks)"><Input inputMode="numeric" value={String(form.weeks)} onChange={(e) => setForm({ ...form, weeks: Math.min(52, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} /></Field>
          <div className="flex items-end"><Button type="submit" variant="primary" busy={busy}>Publish sponsor</Button></div>
        </form>
      </Panel>

      <Panel title="Sponsors">
        {list.length === 0 ? (
          <p className="text-sm text-mute">No sponsors yet. Until there is one, the slot shows an "Advertise your business here" card.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{s.title}</p>
                  <p className="truncate text-sm text-mute">{s.link_url}</p>
                  <p className="text-sm text-mute">Ends {new Date(s.ends_at).toLocaleDateString("en-NG")} · {s.impressions} views · {s.clicks} clicks</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={clsx("rounded-full px-2.5 py-1 text-xs font-bold", live(s) ? "bg-ok-soft text-ok" : "bg-sunk text-mute")}>{live(s) ? "Live" : s.active ? "Ended" : "Paused"}</span>
                  <Button size="sm" variant="secondary" onClick={() => void act(() => adminUpdateSponsor(s.id, { active: !s.active }), s.active ? "Paused." : "Resumed.")}>{s.active ? "Pause" : "Resume"}</Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void act(() => adminUpdateSponsor(s.id, { ends_at: new Date(Math.max(Date.now(), new Date(s.ends_at).getTime()) + 7 * 86400000).toISOString(), active: true }), "Extended by a week.")}
                  >
                    +1 week
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Delete "${s.title}"?`)) void act(() => adminDeleteSponsor(s.id), "Deleted."); }}>Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {settings ? (
        <Panel title="Ad settings">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price per week (₦)" hint="Shown on the Advertise page.">
              <Input inputMode="numeric" value={String(settings.sponsor_weekly_ngn)} onChange={(e) => setSettings({ ...settings, sponsor_weekly_ngn: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            </Field>
          </div>
          <div className="mt-5">
            <Toggle checked={settings.ads_enabled} onChange={(v) => setSettings({ ...settings, ads_enabled: v })} label="Show sponsored cards" description="Turn off to hide every sponsored card across King Codes." />
          </div>
          <Button className="mt-5" variant="primary" onClick={() => void act(() => adminUpdateAdSettings(settings), "Ad settings saved.")}>Save</Button>
        </Panel>
      ) : null}
    </div>
  );
}
