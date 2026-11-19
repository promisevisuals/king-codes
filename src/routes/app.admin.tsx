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

export const Route = createFileRoute("/app/admin")({ component: AdminPage });

type Section = "overview" | "users" | "payments" | "support" | "billing";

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
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Accounts" value={data.total_users} sub={`${week} joined this week`} />
      <Stat label="Active Pro" value={count("pro")} />
      <Stat label="Active Business" value={count("business")} />
      <Stat label="Pending payments" value={data.payments.filter((p) => p.status === "pending").length} />
    </div>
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
