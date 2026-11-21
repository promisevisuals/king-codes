import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import clsx from "clsx";
import { Barcode, Copy, Download, ExternalLink, FileDown, FolderOpen, LayoutList, Lock, Pencil, QrCode, Repeat2, Search, Trash2, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Button, Empty, Field, Input, PageHeader, Panel, Segmented, Spinner, Stat } from "@/components/ui";
import { getAnalytics, type AnalyticsEvent } from "@/lib/api/account";
import { deleteAllCodes, deleteCode, deleteDynamicLink, listCodes, listDynamicLinks, listSequentialQrs, updateDynamicLink, type KCDynamicLink, type KCSequentialQr, type PublicPage, type SavedCode } from "@/lib/api/codes";
import { siteOrigin } from "@/lib/api/core";
import { useApp } from "@/lib/app-state";
import { makeBarcodeSvg } from "@/lib/barcode";
import { openInCreate } from "@/lib/handoff";
import { DEFAULT_DESIGN } from "@/lib/qr/design";
import { downloadDataUrl, downloadText, safeFileName, svgToPng } from "@/lib/qr/export";
import { renderQrSvg } from "@/lib/qr/render";
import { withAttribution } from "@/lib/qr/attribution";
import { toCsv } from "@/lib/zip";

type Tab = "insights" | "saved" | "dynamic";

export const Route = createFileRoute("/app/codes")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => ({
    tab: search.tab === "saved" || search.tab === "dynamic" || search.tab === "insights" ? search.tab : undefined,
  }),
  component: CodesPage,
});

function CodesPage() {
  const { session, ready } = useApp();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const tab: Tab = search.tab ?? "insights";

  if (ready && !session) {
    return (
      <div>
        <PageHeader title="My codes" description="Your saved codes, dynamic links and scan insights." />
        <Empty
          icon={<FolderOpen className="size-6" />}
          title="Sign in to see your codes"
          action={
            <Link to="/app/account">
              <Button variant="primary">Sign in or create an account</Button>
            </Link>
          }
        >
          Codes you save, dynamic links and scan analytics live in your account, on every device.
        </Empty>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="My codes"
        description="Scans, saved codes and links you can change after printing."
        action={
          <div className="w-full sm:w-[26rem]">
            <Segmented
              label="Section"
              value={tab}
              onChange={(t) => void navigate({ to: "/app/codes", search: { tab: t } })}
              options={[
                { value: "insights", label: "Insights" },
                { value: "saved", label: "Saved" },
                { value: "dynamic", label: "Dynamic links" },
              ]}
            />
          </div>
        }
      />
      {tab === "insights" ? <Insights /> : tab === "saved" ? <Saved /> : <Dynamic />}
    </div>
  );
}

/* ================= Insights ================= */

const DAY = 86400000;

function deviceOf(e: AnalyticsEvent) {
  const d = (e.metadata?.device as string) || (e.metadata?.os as string) || "";
  return d || "Unknown";
}
function placeOf(e: AnalyticsEvent) {
  const city = (e.metadata?.city as string) || "";
  const country = (e.metadata?.country as string) || "";
  return city ? `${city}${country ? `, ${country}` : ""}` : country || "Unknown";
}

function Insights() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [events, setEvents] = useState<AnalyticsEvent[] | null>(null);
  const [links, setLinks] = useState<KCDynamicLink[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    setEvents(null);
    setError("");
    getAnalytics(Number(days))
      .then(setEvents)
      .catch((e) => {
        setEvents([]);
        setError(e instanceof Error ? e.message : "Couldn't load insights.");
      });
    listDynamicLinks().then(setLinks).catch(() => setLinks([]));
  }, [days]);

  const stats = useMemo(() => {
    const list = events ?? [];
    const scans = list.filter((e) => e.event_type === "scan" || e.event_type === "unlock");
    const n = Number(days);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const buckets = Array.from({ length: n }, (_, i) => {
      const d = new Date(start.getTime() - (n - 1 - i) * DAY);
      return { key: d.toISOString().slice(0, 10), label: d.toLocaleDateString("en-NG", { day: "numeric", month: "short" }), scans: 0 };
    });
    const index = new Map(buckets.map((b, i) => [b.key, i]));
    for (const e of scans) {
      const d = new Date(e.occurred_at);
      d.setHours(0, 0, 0, 0);
      const i = index.get(new Date(d.getTime()).toISOString().slice(0, 10));
      if (i !== undefined) buckets[i].scans++;
    }
    const count = (fn: (e: AnalyticsEvent) => string) => {
      const m = new Map<string, number>();
      for (const e of scans) m.set(fn(e), (m.get(fn(e)) || 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    };
    const byLink = new Map<string, number>();
    for (const e of scans) {
      const id = e.metadata?.dynamic_link_id as string | undefined;
      if (id) byLink.set(id, (byLink.get(id) || 0) + 1);
    }
    const hours = Array.from({ length: 24 }, () => 0);
    for (const e of scans) hours[new Date(e.occurred_at).getHours()]++;
    const peak = hours.indexOf(Math.max(...hours));
    return {
      scans: scans.length,
      unlocks: list.filter((e) => e.event_type === "unlock").length,
      downloads: list.filter((e) => e.event_type === "download" || e.event_type === "print" || e.event_type === "share").length,
      created: list.filter((e) => e.event_type === "created").length,
      buckets,
      devices: count(deviceOf),
      places: count(placeOf),
      byLink,
      peak: scans.length ? peak : null,
    };
  }, [events, days]);

  if (!events) return <Spinner label="Loading insights" />;

  const topLinks = links
    .map((l) => ({ ...l, period: stats.byLink.get(l.id) || 0 }))
    .sort((a, b) => b.period - a.period || b.scan_count - a.scan_count)
    .slice(0, 6);

  function exportCsv() {
    const rows = [["When", "Event", "Code", "Device", "Place", "Source"]];
    for (const e of events ?? []) {
      rows.push([
        new Date(e.occurred_at).toISOString(),
        e.event_type,
        e.code_id || (e.metadata?.dynamic_link_id as string) || "",
        deviceOf(e),
        placeOf(e),
        (e.metadata?.source as string) || "",
      ]);
    }
    downloadText(toCsv(rows), `king-codes-activity-${days}d.csv`, "text/csv");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-64">
          <Segmented
            label="Period"
            size="sm"
            value={days}
            onChange={setDays}
            options={[
              { value: "7", label: "7 days" },
              { value: "30", label: "30 days" },
              { value: "90", label: "90 days" },
            ]}
          />
        </div>
        <Button size="sm" onClick={exportCsv} disabled={!events.length}>
          <FileDown className="size-4" /> Export CSV
        </Button>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Scans" value={stats.scans.toLocaleString()} sub={stats.peak !== null ? `Busiest around ${String(stats.peak).padStart(2, "0")}:00` : undefined} />
        <Stat label="PIN unlocks" value={stats.unlocks.toLocaleString()} />
        <Stat label="Downloads & shares" value={stats.downloads.toLocaleString()} />
        <Stat label="Codes saved" value={stats.created.toLocaleString()} />
      </div>

      <Panel title="Scans per day" description="Dynamic QR scans, link-page visits and PIN unlocks.">
        {stats.scans ? (
          <div className="h-64 w-full" role="img" aria-label={`Bar chart of scans per day over the last ${days} days`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.buckets} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barCategoryGap={days === "90" ? 1 : 4}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--color-mute)", fontSize: 12 }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--color-mute)", fontSize: 12 }} />
                <Tooltip
                  cursor={{ fill: "var(--color-sunk)" }}
                  contentStyle={{ background: "var(--color-card)", border: "1px solid var(--color-line)", borderRadius: 12, color: "var(--color-ink)" }}
                  labelStyle={{ color: "var(--color-mute)" }}
                  formatter={(v: number) => [v, "Scans"]}
                />
                <Bar dataKey="scans" fill="var(--color-gold)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty icon={<TrendingUp className="size-6" />} title="No scans yet in this period">
            Scans are counted for dynamic QR codes, link pages and protected codes. Create a dynamic QR to start tracking.
          </Empty>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Top links">
          {topLinks.length ? (
            <BarList rows={topLinks.map((l) => [l.label, l.period] as [string, number])} />
          ) : (
            <p className="text-sm text-mute">No dynamic links yet.</p>
          )}
        </Panel>
        <Panel title="Devices">{stats.devices.length ? <BarList rows={stats.devices} /> : <p className="text-sm text-mute">No data yet.</p>}</Panel>
        <Panel title="Places">{stats.places.length ? <BarList rows={stats.places} /> : <p className="text-sm text-mute">No data yet.</p>}</Panel>
      </div>
    </div>
  );
}

function BarList({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <ul className="space-y-3">
      {rows.map(([name, value]) => (
        <li key={name}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="truncate text-ink">{name}</span>
            <span className="tabular-nums text-mute">{value.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-sunk">
            <div className="h-2 rounded-full bg-gold" style={{ width: `${Math.max(3, (value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ================= Saved ================= */

type Filter = "all" | "qr" | "barcode" | "protected" | "page";

function codeText(code: SavedCode) {
  if (code.code_type === "protected") return `${siteOrigin()}/s/${code.id}`;
  if (code.code_type === "page") return `${siteOrigin()}/p/${code.id}`;
  return code.payload;
}

function codePreview(code: SavedCode) {
  try {
    if (code.code_type === "barcode" || code.code_type === "protected_barcode") {
      const format = code.code_type === "barcode" && code.content_kind && /^(CODE128|EAN13|EAN8|UPC|CODE39|ITF14)$/.test(code.content_kind) ? code.content_kind : "CODE128";
      return { ...makeBarcodeSvg(code.code_type === "protected_barcode" ? code.id : code.payload, { showText: true, format: format as "CODE128" }), qr: false };
    }
    const r = renderQrSvg(codeText(code), { ...DEFAULT_DESIGN, ...(code.design || {}) });
    return { svg: r.svg, width: r.width, height: r.height, qr: true };
  } catch {
    return null;
  }
}

const TYPE_LABEL: Record<string, string> = { qr: "QR", barcode: "Barcode", protected: "PIN QR", protected_barcode: "PIN barcode", page: "Link page" };

function Saved() {
  const navigate = useNavigate();
  const { isPro, session, subscription } = useApp();
  const attribute = !isPro && (!session || subscription !== null);
  const [codes, setCodes] = useState<SavedCode[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    listCodes()
      .then(setCodes)
      .catch((e) => {
        setCodes([]);
        toast.error(e instanceof Error ? e.message : "Couldn't load your codes.");
      });
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (codes ?? []).filter((c) => {
      const matchesType =
        filter === "all" ||
        (filter === "qr" && c.code_type === "qr") ||
        (filter === "barcode" && c.code_type === "barcode") ||
        (filter === "protected" && (c.code_type === "protected" || c.code_type === "protected_barcode")) ||
        (filter === "page" && c.code_type === "page");
      return matchesType && (!q || c.label.toLowerCase().includes(q) || (c.code_type !== "protected" && c.payload.toLowerCase().includes(q)));
    });
  }, [codes, query, filter]);

  if (!codes) return <Spinner label="Loading your codes" />;

  function open(code: SavedCode) {
    let page: PublicPage | undefined;
    if (code.code_type === "page") {
      try {
        page = JSON.parse(code.payload) as PublicPage;
      } catch {
        page = undefined;
      }
    }
    openInCreate({
      payload: code.code_type === "protected" ? codeText(code) : code.payload,
      label: code.label,
      code_type: code.code_type,
      content_kind: code.content_kind,
      design: code.design,
      id: code.id,
      page,
    });
    void navigate({ to: "/app" });
  }

  async function download(code: SavedCode) {
    const base = codePreview(code);
    if (!base) return toast.error("Couldn't draw this code.");
    // Free-plan downloads carry the small "Made with King Codes" line, like on the Create screen.
    const transparent = base.qr && !!code.design?.transparent;
    const p = attribute ? withAttribution(base, { background: transparent ? null : "#FFFFFF" }) : base;
    downloadDataUrl(await svgToPng(p.svg, p.width, p.height, 1200), safeFileName(code.label, "png"));
  }

  async function remove(code: SavedCode) {
    if (!window.confirm(`Delete "${code.label}"? Printed copies of this code will stop working if it's protected or a link page.`)) return;
    try {
      await deleteCode(code.id);
      setCodes((list) => (list ?? []).filter((c) => c.id !== code.id));
      toast.success("Deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete this code.");
    }
  }

  async function removeAll() {
    if (!codes?.length) return;
    if (!window.confirm(`Delete all ${codes.length} saved codes? This can't be undone.`)) return;
    try {
      await deleteAllCodes();
      setCodes([]);
      toast.success("All saved codes deleted.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete your codes.");
    }
  }

  if (!codes.length) {
    return (
      <Empty
        icon={<QrCode className="size-6" />}
        title="No saved codes yet"
        action={
          <Link to="/app">
            <Button variant="primary">Create a code</Button>
          </Link>
        }
      >
        Press Save on any code you create and it appears here, with its design.
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
          <Input aria-label="Search codes" placeholder="Search by name or content" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["qr", "QR"],
              ["barcode", "Barcodes"],
              ["protected", "PIN"],
              ["page", "Pages"],
            ] as [Filter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={clsx("min-h-9 rounded-full px-3.5 text-sm font-semibold", filter === value ? "bg-ink text-paper" : "bg-card text-mute shadow-card hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((code) => {
          const p = codePreview(code);
          const Icon = code.code_type === "page" ? LayoutList : code.code_type.startsWith("protected") ? Lock : code.code_type === "barcode" ? Barcode : QrCode;
          return (
            <li key={code.id} className="flex gap-4 rounded-[20px] bg-card p-4 shadow-card">
              <div className={clsx("grid shrink-0 place-items-center rounded-xl bg-white p-1.5", p?.qr === false ? "h-20 w-28" : "size-20")}>
                {p ? <div className="w-full [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: p.svg }} /> : <Icon className="size-6 text-mute" />}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="truncate font-semibold text-ink">{code.label}</p>
                <p className="flex items-center gap-1.5 text-xs text-mute">
                  <Icon className="size-3.5" /> {TYPE_LABEL[code.code_type] || code.code_type} · {new Date(code.created_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}
                </p>
                {code.code_type !== "protected" && code.code_type !== "page" ? (
                  <p className="mt-1 line-clamp-1 break-all text-sm text-mute">{code.payload}</p>
                ) : null}
                <div className="mt-auto flex gap-1 pt-2">
                  <Button size="sm" variant="ghost" onClick={() => open(code)} aria-label={`Open ${code.label}`}>
                    <Pencil className="size-4" /> {code.code_type === "page" ? "Edit" : "Open"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void download(code)} aria-label={`Download ${code.label}`}>
                    <Download className="size-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => void remove(code)} aria-label={`Delete ${code.label}`}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!shown.length ? <p className="py-6 text-center text-sm text-mute">No codes match.</p> : null}
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" className="text-danger" onClick={() => void removeAll()}>
          Delete all saved codes
        </Button>
      </div>
    </div>
  );
}

/* ================= Dynamic links ================= */

function Dynamic() {
  const { isPro, upgrade } = useApp();
  const [links, setLinks] = useState<KCDynamicLink[] | null>(null);
  const [editing, setEditing] = useState<{ id: string; label: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [series, setSeries] = useState<KCSequentialQr[]>([]);

  useEffect(() => {
    listDynamicLinks()
      .then(setLinks)
      .catch(() => setLinks([]));
    listSequentialQrs()
      .then(setSeries)
      .catch(() => setSeries([]));
  }, []);

  if (!links) return <Spinner label="Loading links" />;

  if (!links.length && !series.length) {
    return (
      <Empty
        icon={<Repeat2 className="size-6" />}
        title="No dynamic links yet"
        action={
          isPro ? (
            <Link to="/app">
              <Button variant="primary">Create one</Button>
            </Link>
          ) : (
            <Button variant="gold" onClick={() => upgrade("Dynamic QR codes you can edit after printing")}>
              Unlock dynamic QR
            </Button>
          )
        }
      >
        A dynamic QR points to a short King Codes link. Change the destination any time, even after printing, and see every scan.
      </Empty>
    );
  }

  async function save() {
    if (!editing) return;
    setBusy(true);
    try {
      const updated = await updateDynamicLink(editing.id, editing.label, editing.url);
      setLinks((list) => (list ?? []).map((l) => (l.id === updated.id ? { ...l, ...updated } : l)));
      setEditing(null);
      toast.success("Destination updated. Printed codes now open the new link.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update this link.");
    } finally {
      setBusy(false);
    }
  }

  async function download(link: KCDynamicLink) {
    const r = renderQrSvg(`${siteOrigin()}/r/${link.slug}`, DEFAULT_DESIGN);
    downloadDataUrl(await svgToPng(r.svg, r.width, r.height, 1200), safeFileName(link.label, "png"));
  }

  async function remove(link: KCDynamicLink) {
    if (!window.confirm(`Delete "${link.label}"? Printed copies will stop working.`)) return;
    try {
      await deleteDynamicLink(link.id);
      setLinks((list) => (list ?? []).filter((l) => l.id !== link.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete this link.");
    }
  }

  return (
    <div className="space-y-8">
    <ul className="space-y-3">
      {links.map((link) => {
        const short = `${siteOrigin()}/r/${link.slug}`;
        const expired = link.expires_at && new Date(link.expires_at).getTime() < Date.now();
        const full = link.max_scans !== null && link.scan_count >= link.max_scans;
        return (
          <li key={link.id} className="rounded-[20px] bg-card p-4 shadow-card sm:p-5">
            {editing?.id === link.id ? (
              <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
                <Field label="Name">
                  <Input value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} />
                </Field>
                <Field label="Opens">
                  <Input value={editing.url} autoCapitalize="none" onChange={(e) => setEditing({ ...editing, url: e.target.value })} />
                </Field>
                <div className="flex gap-2">
                  <Button variant="primary" busy={busy} onClick={() => void save()}>
                    Save
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{link.label}</p>
                  <p className="truncate text-sm text-mute">Opens {link.destination_url}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mute">
                    <span className="font-semibold text-ink">{link.scan_count.toLocaleString()} scans</span>
                    {link.max_scans ? <span>Limit {link.max_scans.toLocaleString()}</span> : null}
                    {link.expires_at ? <span>Expires {new Date(link.expires_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}</span> : null}
                    {expired ? <span className="font-semibold text-danger">Expired</span> : full ? <span className="font-semibold text-danger">Limit reached</span> : <span className="font-semibold text-ok">Live</span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(short).then(() => toast.success("Short link copied."))}>
                    <Copy className="size-4" /> Copy link
                  </Button>
                  <a href={short} target="_blank" rel="noreferrer" className="contents">
                    <Button size="sm" variant="ghost" aria-label="Test link">
                      <ExternalLink className="size-4" />
                    </Button>
                  </a>
                  <Button size="sm" variant="ghost" onClick={() => void download(link)} aria-label="Download QR">
                    <Download className="size-4" />
                  </Button>
                  <Button size="sm" onClick={() => setEditing({ id: link.id, label: link.label, url: link.destination_url })}>
                    <Pencil className="size-4" /> Change destination
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => void remove(link)} aria-label="Delete link">
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
    {series.length ? (
      <section>
        <h2 className="mb-3 font-display text-xl text-ink">Message series</h2>
        <ul className="space-y-3">
          {series.map((q) => {
            const short = `${siteOrigin()}/q/${q.slug}`;
            return (
              <li key={q.id} className="flex flex-wrap items-center gap-4 rounded-[20px] bg-card p-4 shadow-card sm:p-5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{q.label}</p>
                  <p className="text-sm text-mute">
                    {q.messages.length} messages · {Number(q.scan_count).toLocaleString()} scans
                    {q.scan_count >= q.messages.length ? " · all messages shown" : ` · next is #${Number(q.scan_count) + 1}`}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(short).then(() => toast.success("Link copied."))}>
                    <Copy className="size-4" /> Copy link
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Download QR"
                    onClick={async () => {
                      const r = renderQrSvg(short, DEFAULT_DESIGN);
                      downloadDataUrl(await svgToPng(r.svg, r.width, r.height, 1200), safeFileName(q.label, "png"));
                    }}
                  >
                    <Download className="size-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null}
    </div>
  );
}
