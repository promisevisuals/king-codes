import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { usePlayApp } from "@/lib/playstore";
import clsx from "clsx";
import { TriangleAlert, Building2, Clock, Download, FileDown, Minus, MonitorSmartphone, Package, Plus, Printer, RefreshCw, Search, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Empty, Field, Input, Notice, PageHeader, Panel, Segmented, Select, Spinner, Stat, Toggle } from "@/components/ui";
import {
  addEmployee,
  adjustInventoryStock,
  createInventoryProduct,
  createOrganisation,
  getAttendanceReport,
  listEmployees,
  listInventoryProducts,
  listOrganisations,
  markAttendance,
  rotateCheckinSecret,
  setEmployeeActive,
  updateOrganisation,
  type AttendanceRow,
  type KCEmployee,
  type KCInventoryProduct,
  type KCOrganisation,
} from "@/lib/api/business";
import { siteOrigin } from "@/lib/api/core";
import { naira, useApp } from "@/lib/app-state";
import { makeBarcodePng } from "@/lib/barcode";
import { checkinSignature } from "@/lib/checkin";
import { DEFAULT_DESIGN } from "@/lib/qr/design";
import { downloadDataUrl, downloadText, printImage, svgToPng } from "@/lib/qr/export";
import { renderQrSvg } from "@/lib/qr/render";
import { toCsv } from "@/lib/zip";

type Tab = "today" | "staff" | "checkin" | "reports" | "inventory";

export const Route = createFileRoute("/app/business")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab: ["today", "staff", "checkin", "reports", "inventory"].includes(String(s.tab)) ? (s.tab as Tab) : undefined,
  }),
  component: BusinessPage,
});

function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
const time = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) : "—");

function BusinessPage() {
  const { session, ready, isBusiness, isPro, upgrade, prices } = useApp();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const tab: Tab = search.tab ?? (isBusiness ? "today" : "inventory");

  const [orgs, setOrgs] = useState<KCOrganisation[] | null>(null);
  const [orgId, setOrgId] = useState("");
  const [staff, setStaff] = useState<KCEmployee[]>([]);
  const [newOrg, setNewOrg] = useState("");

  const org = orgs?.find((o) => o.id === orgId) ?? null;

  const loadOrgs = useCallback(async () => {
    try {
      const list = await listOrganisations();
      setOrgs(list);
      setOrgId((current) => (list.some((o) => o.id === current) ? current : list[0]?.id || ""));
    } catch {
      setOrgs([]);
    }
  }, []);

  useEffect(() => {
    if (session && isBusiness) void loadOrgs();
  }, [session, isBusiness, loadOrgs]);

  useEffect(() => {
    if (!orgId) return setStaff([]);
    listEmployees(orgId).then(setStaff).catch(() => setStaff([]));
  }, [orgId]);

  if (ready && !session) {
    return (
      <div>
        <PageHeader title="Business" description="QR staff check-in, attendance reports and inventory barcodes." />
        <Empty icon={<Building2 className="size-6" />} title="Sign in to use business tools" action={<Link to="/app/account"><Button variant="primary">Sign in</Button></Link>}>
          Your staff list, attendance and stock are stored securely in your account.
        </Empty>
      </div>
    );
  }

  const tabs: { value: Tab; label: string }[] = [
    { value: "today", label: "Today" },
    { value: "staff", label: "Staff" },
    { value: "checkin", label: "Check-in QR" },
    { value: "reports", label: "Reports" },
    { value: "inventory", label: "Inventory" },
  ];

  return (
    <div>
      <PageHeader
        title="Business"
        description={
          <>
            Staff clock in by scanning a QR at your door. You see who's in, who's late, and export the month.{" "}
            <Link to="/app/dine" className="font-semibold text-gold-deep underline underline-offset-2">
              Run a restaurant or lounge? Set up table ordering
            </Link>
          </>
        }
        action={
          isBusiness && orgs && orgs.length > 1 ? (
            <Select aria-label="Business" value={orgId} onChange={(e) => setOrgId(e.target.value)} className="w-56">
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          ) : null
        }
      />
      <div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex min-w-max gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={tab === t.value}
              onClick={() => void navigate({ to: "/app/business", search: { tab: t.value } })}
              className={clsx("min-h-10 rounded-full px-4 text-sm font-semibold", tab === t.value ? "bg-ink text-paper" : "bg-card text-mute shadow-card hover:text-ink")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "inventory" ? (
        isPro ? (
          <Inventory />
        ) : (
          <Upsell
            title="Inventory barcodes"
            text="Register products, print Code 128 labels, scan to find items and record stock in and out. Low-stock alerts included."
            onUpgrade={() => upgrade("Inventory barcodes with stock tracking")}
            price={`From ${naira(prices.pro_monthly_ngn)} a month with Pro`}
          />
        )
      ) : !isBusiness ? (
        <Upsell
          title="QR staff check-in"
          text="Put a QR on your door or a tablet at reception. Staff scan it with their own phone and type their staff ID once; after that it's one tap. The code changes every 30 seconds, so nobody can clock in from home with a photo."
          onUpgrade={() => upgrade("QR staff check-in and attendance reports", "business")}
          price={`${naira(prices.business_monthly_ngn)} a month for up to ${prices.business_employee_limit} staff`}
        />
      ) : !orgs ? (
        <Spinner />
      ) : !org ? (
        <Panel title="Set up your business" description="Name the workplace your staff check in to. You can add more branches later.">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} placeholder="e.g. Kings Bakery, Ikeja" />
            <Button
              variant="primary"
              disabled={!newOrg.trim()}
              onClick={async () => {
                try {
                  const created = await createOrganisation(newOrg.trim());
                  setNewOrg("");
                  await loadOrgs();
                  setOrgId(created.id);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Couldn't create the business.");
                }
              }}
            >
              Create business
            </Button>
          </div>
        </Panel>
      ) : tab === "today" ? (
        <Today org={org} staff={staff} />
      ) : tab === "staff" ? (
        <Staff org={org} staff={staff} setStaff={setStaff} newOrg={newOrg} setNewOrg={setNewOrg} onOrgCreated={loadOrgs} />
      ) : tab === "checkin" ? (
        <CheckinSetup org={org} onChanged={loadOrgs} />
      ) : (
        <Reports org={org} staff={staff} />
      )}
    </div>
  );
}

function Upsell({ title, text, onUpgrade, price }: { title: string; text: string; onUpgrade: () => void; price: string }) {
  const play = usePlayApp();
  return (
    <div className="grid gap-6 rounded-[24px] bg-onyx p-6 text-[#FAF8F3] sm:p-8 lg:grid-cols-[1.3fr_1fr] lg:items-center">
      <div>
        <h2 className="font-display text-3xl text-[#F1CF72]">{title}</h2>
        <p className="mt-3 max-w-prose text-[#CFC8B8]">{text}</p>
        {play ? (
          <p className="mt-4 font-semibold">Included with King Codes Pro and Business. Accounts with the plan see it here after signing in.</p>
        ) : (
          <>
            <p className="mt-4 font-semibold">{price}</p>
            <Button variant="gold" className="mt-5" onClick={onUpgrade}>
              See plans
            </Button>
          </>
        )}
      </div>
      <ul className="space-y-3 text-sm text-[#CFC8B8]">
        <li className="flex gap-3"><Clock className="size-5 shrink-0 text-[#F1CF72]" /> Late arrivals flagged against your opening time</li>
        <li className="flex gap-3"><MonitorSmartphone className="size-5 shrink-0 text-[#F1CF72]" /> Warns you when one phone clocks in for several staff</li>
        <li className="flex gap-3"><FileDown className="size-5 shrink-0 text-[#F1CF72]" /> Monthly report and CSV for payroll</li>
      </ul>
    </div>
  );
}

/* ---------------- Today ---------------- */

function Today({ org, staff }: { org: KCOrganisation; staff: KCEmployee[] }) {
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const today = localDay();
  const load = useCallback(() => {
    getAttendanceReport(org.id, today, today)
      .then(setRows)
      .catch(() => setRows([]));
  }, [org.id, today]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, [load]);

  if (!rows) return <Spinner />;
  const active = staff.filter((s) => s.active);
  const byEmp = new Map(rows.map((r) => [r.employee_id, r]));
  const present = active.filter((s) => byEmp.has(s.id));
  const late = rows.filter((r) => r.is_late).length;
  const deviceCounts = new Map<string, number>();
  rows.forEach((r) => r.device_hash && deviceCounts.set(r.device_hash, (deviceCounts.get(r.device_hash) || 0) + 1));
  const shared = rows.filter((r) => r.device_hash && (deviceCounts.get(r.device_hash) || 0) > 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Checked in" value={`${present.length}/${active.length}`} />
        <Stat label="Late" value={late} tone={late ? "danger" : undefined} />
        <Stat label="Not in yet" value={active.length - present.length} />
        <Stat label="Opening time" value={(org.work_start || "09:00").slice(0, 5)} sub={`${org.late_grace_minutes ?? 15} min grace`} />
      </div>
      {shared.length ? (
        <Notice tone="warn">
          <span className="inline-flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-4" /> {shared.length} check-ins today came from a phone used by more than one person.
          </span>{" "}
          Check the Reports tab for names.
        </Notice>
      ) : null}
      <Panel title={new Date().toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })} action={<Button size="sm" variant="ghost" onClick={load}><RefreshCw className="size-4" /> Refresh</Button>}>
        {active.length ? (
          <ul className="divide-y divide-line">
            {active.map((s) => {
              const r = byEmp.get(s.id);
              return (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <span className={clsx("size-2.5 shrink-0 rounded-full", r ? (r.is_late ? "bg-warn" : "bg-ok") : "bg-line")} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{s.full_name}</p>
                    <p className="text-xs text-mute">ID {s.employee_code}</p>
                  </div>
                  <div className="text-right text-sm">
                    {r ? (
                      <>
                        <p className="font-semibold text-ink">
                          In {time(r.check_in)}
                          {r.check_out ? ` · Out ${time(r.check_out)}` : ""}
                        </p>
                        <p className={clsx("text-xs", r.is_late ? "font-semibold text-warn" : "text-mute")}>{r.is_late ? "Late" : r.method === "manual" ? "Marked by you" : "On time"}</p>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          try {
                            await markAttendance(org.id, s.id, today);
                            load();
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Couldn't mark attendance.");
                          }
                        }}
                      >
                        Mark present
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty icon={<Users className="size-6" />} title="Add your staff first">
            Go to the Staff tab and add each person with a short staff ID they'll type when checking in.
          </Empty>
        )}
      </Panel>
    </div>
  );
}

/* ---------------- Staff ---------------- */

function Staff({
  org,
  staff,
  setStaff,
  newOrg,
  setNewOrg,
  onOrgCreated,
}: {
  org: KCOrganisation;
  staff: KCEmployee[];
  setStaff: (s: KCEmployee[]) => void;
  newOrg: string;
  setNewOrg: (v: string) => void;
  onOrgCreated: () => Promise<void>;
}) {
  const { prices } = useApp();
  const [form, setForm] = useState({ name: "", code: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const activeCount = staff.filter((s) => s.active).length;

  async function add() {
    setBusy(true);
    try {
      const e = await addEmployee(org.id, form.name.trim(), form.code.trim().toUpperCase(), form.phone.trim());
      setStaff([...staff, e].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      setForm({ name: "", code: "", phone: "" });
      toast.success(`${e.full_name} added.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add this person.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title={`Staff · ${activeCount} active`} description={`Up to ${prices.business_employee_limit} active staff per business.`}>
        {staff.length ? (
          <ul className="divide-y divide-line">
            {staff.map((s) => (
              <li key={s.id} className={clsx("flex items-center gap-3 py-3", !s.active && "opacity-55")}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{s.full_name}</p>
                  <p className="text-xs text-mute">
                    ID {s.employee_code}
                    {s.phone ? ` · ${s.phone}` : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await setEmployeeActive(s.id, !s.active);
                      setStaff(staff.map((x) => (x.id === s.id ? { ...x, active: !s.active } : x)));
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Couldn't update.");
                    }
                  }}
                >
                  {s.active ? "Deactivate" : "Reactivate"}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mute">No staff yet. Add the first person on the right.</p>
        )}
      </Panel>
      <div className="space-y-5">
        <Panel title="Add a person">
          <div className="space-y-3">
            <Field label="Full name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Staff ID" hint="Short and unique, like KB014. They type this when checking in.">
              <Input value={form.code} autoCapitalize="characters" onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\s/g, "").slice(0, 20) })} />
            </Field>
            <Field label="Phone" optional>
              <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Button variant="primary" block busy={busy} disabled={!form.name.trim() || !form.code.trim()} onClick={() => void add()}>
              <UserPlus className="size-4" /> Add to {org.name}
            </Button>
          </div>
        </Panel>
        <Panel title="Another branch?">
          <div className="flex gap-2">
            <Input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} placeholder="Branch name" />
            <Button
              disabled={!newOrg.trim()}
              onClick={async () => {
                try {
                  await createOrganisation(newOrg.trim());
                  setNewOrg("");
                  await onOrgCreated();
                  toast.success("Branch added. Switch between them at the top of the page.");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Couldn't add the branch.");
                }
              }}
            >
              Add
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ---------------- Check-in setup ---------------- */

function CheckinSetup({ org, onChanged }: { org: KCOrganisation; onChanged: () => Promise<void> }) {
  const [settings, setSettings] = useState({
    work_start: (org.work_start || "09:00").slice(0, 5),
    late_grace_minutes: String(org.late_grace_minutes ?? 15),
    require_rotating: org.require_rotating ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [staticQr, setStaticQr] = useState<string | null>(null);
  const ready = Boolean(org.checkin_secret);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!org.checkin_secret || settings.require_rotating) return setStaticQr(null);
      const s = await checkinSignature(org.checkin_secret, org.id, "static");
      const r = renderQrSvg(`${siteOrigin()}/checkin/${org.id}?t=static&s=${s}`, {
        ...DEFAULT_DESIGN,
        dot: "rounded",
        eye: "rounded",
        frame: "label-bottom",
        frameText: "Staff check-in",
        ecc: "Q",
      });
      if (!cancelled) setStaticQr(await svgToPng(r.svg, r.width, r.height, 1200));
    })();
    return () => {
      cancelled = true;
    };
  }, [org.checkin_secret, org.id, settings.require_rotating]);

  async function save() {
    setBusy(true);
    try {
      await updateOrganisation(org.id, {
        work_start: settings.work_start,
        late_grace_minutes: Math.max(0, Math.min(240, Number(settings.late_grace_minutes) || 0)),
        require_rotating: settings.require_rotating,
      });
      await onChanged();
      toast.success("Check-in settings saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save settings.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <Notice tone="warn">
        QR check-in needs the latest database update. Apply the migration <code>20261119090000_king_codes_redesign.sql</code> and redeploy the gateway, then reload this page.
      </Notice>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="How staff check in" description="Pick the option that suits your door.">
        <div className="space-y-5">
          <Toggle
            checked={settings.require_rotating}
            onChange={(v) => setSettings({ ...settings, require_rotating: v })}
            label="Rotating code (recommended)"
            description="Show the code on a tablet or old phone at the entrance. It changes every 30 seconds, so a photo of it is useless later."
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opening time">
              <Input type="time" value={settings.work_start} onChange={(e) => setSettings({ ...settings, work_start: e.target.value })} />
            </Field>
            <Field label="Grace period (minutes)">
              <Input inputMode="numeric" value={settings.late_grace_minutes} onChange={(e) => setSettings({ ...settings, late_grace_minutes: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            </Field>
          </div>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            Save settings
          </Button>
        </div>
      </Panel>

      {settings.require_rotating ? (
        <Panel title="Door screen" description="Open this on a tablet at the entrance and leave it running. Signing in is only needed once.">
          <div className="space-y-3">
            <Link to="/kiosk/$orgId" params={{ orgId: org.id }} target="_blank">
              <Button variant="gold" block size="lg">
                <MonitorSmartphone className="size-5" /> Open door screen
              </Button>
            </Link>
            <p className="text-sm text-mute">Tip: on the tablet, add the page to the home screen and turn off auto-lock.</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                if (!window.confirm("Reset the check-in key? Open door screens and printed codes will stop working until you reopen or reprint them.")) return;
                try {
                  await rotateCheckinSecret(org.id);
                  await onChanged();
                  toast.success("Check-in key reset.");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Couldn't reset the key.");
                }
              }}
            >
              <RefreshCw className="size-4" /> Reset check-in key
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel title="Printed check-in QR" description="Print and stick it by the door. Less secure than the rotating screen: anyone with a photo of it can check in.">
          {staticQr ? (
            <>
              <img src={staticQr} alt="Staff check-in QR code" className="mx-auto w-56 rounded-xl bg-white p-2 shadow-card" />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button onClick={() => printImage(staticQr, org.name)}>
                  <Printer className="size-4" /> Print
                </Button>
                <Button onClick={() => downloadDataUrl(staticQr, "staff-check-in.png")}>
                  <Download className="size-4" /> Download
                </Button>
              </div>
            </>
          ) : (
            <Spinner />
          )}
        </Panel>
      )}
    </div>
  );
}

/* ---------------- Reports ---------------- */

function Reports({ org, staff }: { org: KCOrganisation; staff: KCEmployee[] }) {
  const [month, setMonth] = useState(() => localDay().slice(0, 7));
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [view, setView] = useState<"summary" | "log">("summary");

  useEffect(() => {
    setRows(null);
    const [y, m] = month.split("-").map(Number);
    const from = `${month}-01`;
    const to = localDay(new Date(y, m, 0));
    getAttendanceReport(org.id, from, to)
      .then(setRows)
      .catch(() => setRows([]));
  }, [org.id, month]);

  const names = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const summary = useMemo(() => {
    const list = rows ?? [];
    const devicePeople = new Map<string, Set<string>>();
    list.forEach((r) => {
      if (!r.device_hash) return;
      const key = `${r.attendance_day}|${r.device_hash}`;
      if (!devicePeople.has(key)) devicePeople.set(key, new Set());
      devicePeople.get(key)!.add(r.employee_id);
    });
    const flagged = new Set<string>();
    devicePeople.forEach((people) => people.size > 1 && people.forEach((p) => flagged.add(p)));
    return staff.map((s) => {
      const mine = list.filter((r) => r.employee_id === s.id);
      const mins = mine.map((r) => {
        const d = new Date(r.check_in);
        return d.getHours() * 60 + d.getMinutes();
      });
      const avg = mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null;
      const hours = mine.filter((r) => r.check_out).reduce((sum, r) => sum + (new Date(r.check_out!).getTime() - new Date(r.check_in).getTime()) / 3600000, 0);
      return {
        s,
        days: mine.length,
        late: mine.filter((r) => r.is_late).length,
        avg: avg === null ? "—" : `${String(Math.floor(avg / 60)).padStart(2, "0")}:${String(avg % 60).padStart(2, "0")}`,
        hours: Math.round(hours * 10) / 10,
        flagged: flagged.has(s.id),
      };
    });
  }, [rows, staff]);

  function exportCsv() {
    const header = view === "summary" ? [["Name", "Staff ID", "Days present", "Late", "Average check-in", "Hours recorded", "Shared phone flag"]] : [["Date", "Name", "Staff ID", "In", "Out", "Late", "Method"]];
    const body =
      view === "summary"
        ? summary.map((r) => [r.s.full_name, r.s.employee_code, r.days, r.late, r.avg, r.hours, r.flagged ? "Yes" : ""])
        : (rows ?? []).map((r) => [r.attendance_day, names.get(r.employee_id)?.full_name || "", names.get(r.employee_id)?.employee_code || "", time(r.check_in), time(r.check_out), r.is_late ? "Yes" : "", r.method]);
    downloadText(toCsv([...header, ...body]), `${org.name.replace(/\W+/g, "-").toLowerCase()}-attendance-${month}.csv`, "text/csv");
  }

  return (
    <Panel
      title="Attendance report"
      action={
        <Button size="sm" onClick={exportCsv} disabled={!rows?.length}>
          <FileDown className="size-4" /> CSV
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" aria-label="Month" />
        <div className="w-60">
          <Segmented label="View" size="sm" value={view} onChange={setView} options={[{ value: "summary", label: "Summary" }, { value: "log", label: "Daily log" }]} />
        </div>
      </div>
      {!rows ? (
        <Spinner />
      ) : !rows.length ? (
        <p className="text-sm text-mute">No attendance recorded this month.</p>
      ) : view === "summary" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-mute">
              <tr className="border-b border-line">
                <th className="py-2 font-semibold">Name</th>
                <th className="py-2 text-right font-semibold">Days</th>
                <th className="py-2 text-right font-semibold">Late</th>
                <th className="py-2 text-right font-semibold">Avg. in</th>
                <th className="py-2 text-right font-semibold">Hours</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((r) => (
                <tr key={r.s.id} className="border-b border-line last:border-0">
                  <td className="py-2.5">
                    <span className="font-semibold text-ink">{r.s.full_name}</span>
                    {r.flagged ? (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">
                        <TriangleAlert className="size-3" /> Shared phone
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{r.days}</td>
                  <td className={clsx("py-2.5 text-right tabular-nums", r.late && "font-semibold text-warn")}>{r.late}</td>
                  <td className="py-2.5 text-right tabular-nums">{r.avg}</td>
                  <td className="py-2.5 text-right tabular-nums">{r.hours || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-mute">
              <tr className="border-b border-line">
                <th className="py-2 font-semibold">Date</th>
                <th className="py-2 font-semibold">Name</th>
                <th className="py-2 font-semibold">In</th>
                <th className="py-2 font-semibold">Out</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.attendance_day}-${r.employee_id}`} className="border-b border-line last:border-0">
                  <td className="py-2.5 tabular-nums">{new Date(`${r.attendance_day}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</td>
                  <td className="py-2.5 font-semibold text-ink">{names.get(r.employee_id)?.full_name || "Former staff"}</td>
                  <td className="py-2.5 tabular-nums">{time(r.check_in)}</td>
                  <td className="py-2.5 tabular-nums">{time(r.check_out)}</td>
                  <td className={clsx("py-2.5", r.is_late ? "font-semibold text-warn" : "text-mute")}>{r.is_late ? "Late" : r.method === "manual" ? "Manual" : "On time"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ---------------- Inventory ---------------- */

function Inventory() {
  const [products, setProducts] = useState<KCInventoryProduct[] | null>(null);
  const [form, setForm] = useState({ name: "", sku: "", qty: "0", threshold: "5", unit: "pcs" });
  const [query, setQuery] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listInventoryProducts()
      .then(setProducts)
      .catch(() => setProducts([]));
  }, []);

  async function add() {
    const sku = form.sku.trim().toUpperCase();
    if (!/^[A-Z0-9._/-]{1,40}$/.test(sku)) return toast.error("Use letters, numbers, dots, dashes or slashes for the SKU (up to 40).");
    setBusy(true);
    try {
      const p = await createInventoryProduct({
        name: form.name.trim(),
        sku,
        barcode_value: sku,
        quantity: Number(form.qty) || 0,
        low_stock_threshold: Number(form.threshold) || 0,
        unit: form.unit.trim() || "pcs",
      });
      setProducts((list) => [...(list ?? []), p].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ name: "", sku: "", qty: "0", threshold: form.threshold, unit: form.unit });
      toast.success(`${p.name} added.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add this product.");
    } finally {
      setBusy(false);
    }
  }

  async function adjust(p: KCInventoryProduct, sign: 1 | -1) {
    const amount = Number(amounts[p.id] || "1");
    if (!Number.isInteger(amount) || amount < 1) return toast.error("Enter a whole number.");
    try {
      const updated = await adjustInventoryStock(p.id, amount * sign, sign > 0 ? "Stock received" : "Stock removed");
      const next = Array.isArray(updated) ? (updated as KCInventoryProduct[])[0] : updated;
      setProducts((list) => (list ?? []).map((x) => (x.id === p.id ? { ...x, ...next } : x)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update stock.");
    }
  }

  function label(p: KCInventoryProduct) {
    try {
      printImage(makeBarcodePng(p.barcode_value, { showText: true }), p.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the label.");
    }
  }

  if (!products) return <Spinner />;
  const low = products.filter((p) => p.quantity <= p.low_stock_threshold);
  const q = query.trim().toLowerCase();
  const shown = products.filter((p) => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Products" value={products.length} />
        <Stat label="Units in stock" value={products.reduce((n, p) => n + p.quantity, 0).toLocaleString()} />
        <Stat label="Low stock" value={low.length} tone={low.length ? "danger" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Stock">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
            <Input aria-label="Search products" placeholder="Search name or SKU" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
          </div>
          {shown.length ? (
            <ul className="divide-y divide-line">
              {shown.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{p.name}</p>
                    <p className="text-xs text-mute">SKU {p.sku}</p>
                  </div>
                  <p className={clsx("w-24 text-right font-display text-xl tabular-nums", p.quantity <= p.low_stock_threshold ? "text-danger" : "text-ink")}>
                    {p.quantity} <span className="font-sans text-xs text-mute">{p.unit}</span>
                  </p>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Remove stock of ${p.name}`} onClick={() => void adjust(p, -1)}>
                      <Minus className="size-4" />
                    </Button>
                    <Input
                      aria-label={`Quantity to adjust for ${p.name}`}
                      inputMode="numeric"
                      value={amounts[p.id] ?? "1"}
                      onChange={(e) => setAmounts({ ...amounts, [p.id]: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                      className="!min-h-9 w-16 text-center"
                    />
                    <Button size="sm" variant="ghost" aria-label={`Add stock of ${p.name}`} onClick={() => void adjust(p, 1)}>
                      <Plus className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Print label for ${p.name}`} onClick={() => label(p)}>
                      <Printer className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={<Package className="size-6" />} title={products.length ? "No products match" : "No products yet"}>
              {products.length ? "Try another search." : "Add your first product and print its barcode label."}
            </Empty>
          )}
        </Panel>
        <Panel title="Add a product">
          <div className="space-y-3">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="SKU / barcode" hint="Printed as a Code 128 barcode.">
              <Input value={form.sku} autoCapitalize="characters" onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Opening qty">
                <Input inputMode="numeric" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value.replace(/\D/g, "") })} />
              </Field>
              <Field label="Alert at">
                <Input inputMode="numeric" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value.replace(/\D/g, "") })} />
              </Field>
              <Field label="Unit">
                <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value.slice(0, 24) })} />
              </Field>
            </div>
            <Button variant="primary" block busy={busy} disabled={!form.name.trim() || !form.sku.trim()} onClick={() => void add()}>
              Add product
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
