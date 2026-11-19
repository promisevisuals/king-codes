import { createFileRoute, Link } from "@tanstack/react-router";
import { Maximize2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CrownMark } from "@/components/brand";
import { Button } from "@/components/ui";
import { getAttendanceReport, getOrganisation, listEmployees, type AttendanceRow, type KCEmployee, type KCOrganisation } from "@/lib/api/business";
import { siteOrigin } from "@/lib/api/core";
import { useApp } from "@/lib/app-state";
import { CHECKIN_WINDOW_MS, checkinSignature, currentWindow } from "@/lib/checkin";
import { DEFAULT_DESIGN } from "@/lib/qr/design";
import { renderQrSvg } from "@/lib/qr/render";

export const Route = createFileRoute("/kiosk/$orgId")({ component: Kiosk });

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Kiosk() {
  const { orgId } = Route.useParams();
  const { session, ready } = useApp();
  const [org, setOrg] = useState<KCOrganisation | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [svg, setSvg] = useState("");
  const [recent, setRecent] = useState<AttendanceRow[]>([]);
  const [staff, setStaff] = useState<KCEmployee[]>([]);

  useEffect(() => {
    if (!session) return;
    getOrganisation(orgId)
      .then((o) => (o ? setOrg(o) : setError("This business wasn't found in your account.")))
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load this business."));
    listEmployees(orgId).then(setStaff).catch(() => undefined);
  }, [orgId, session]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const win = currentWindow(now);
  useEffect(() => {
    if (!org?.checkin_secret) return;
    let cancelled = false;
    void checkinSignature(org.checkin_secret, org.id, win).then((s) => {
      if (cancelled) return;
      const url = `${siteOrigin()}/checkin/${org.id}?t=${win}&s=${s}`;
      setSvg(renderQrSvg(url, { ...DEFAULT_DESIGN, dot: "rounded", eye: "rounded", ecc: "Q", margin: 2 }).svg);
    });
    return () => {
      cancelled = true;
    };
  }, [org, win]);

  useEffect(() => {
    if (!org) return;
    const load = () => getAttendanceReport(org.id, today(), today()).then(setRecent).catch(() => undefined);
    load();
    const t = window.setInterval(load, 10000);
    return () => window.clearInterval(t);
  }, [org]);

  // Keep the screen awake where supported.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => undefined);
    return () => void lock?.release();
  }, []);

  const names = useMemo(() => new Map(staff.map((s) => [s.id, s.full_name])), [staff]);
  const secondsLeft = Math.ceil((CHECKIN_WINDOW_MS - (now % CHECKIN_WINDOW_MS)) / 1000);
  const latest = [...recent].sort((a, b) => (b.check_out || b.check_in).localeCompare(a.check_out || a.check_in)).slice(0, 5);

  if (ready && !session) {
    return (
      <Shell>
        <p className="text-[#CFC8B8]">Sign in on this device to show the door screen.</p>
        <Link to="/app/account">
          <Button variant="gold" className="mt-4">
            Sign in
          </Button>
        </Link>
      </Shell>
    );
  }
  if (error) {
    return (
      <Shell>
        <p className="text-[#CFC8B8]">{error}</p>
      </Shell>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col bg-onyx px-6 py-8 text-[#FAF8F3] sm:px-10">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CrownMark className="size-10" eye="#17131F" />
          <div>
            <p className="font-display text-2xl">{org?.name || "Loading…"}</p>
            <p className="text-sm text-[#A69FB2]">Staff check-in</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl tabular-nums">{new Date(now).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })}</p>
          <p className="text-sm text-[#A69FB2]">{new Date(now).toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center gap-6 py-8 lg:flex-row lg:gap-16">
        <div className="w-full max-w-[min(70vh,440px)]">
          <div className="rounded-[28px] bg-white p-5 shadow-lift [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-onyx-2">
            <div className="h-full rounded-full bg-[#F1CF72] transition-[width] duration-1000 ease-linear" style={{ width: `${(secondsLeft / 30) * 100}%` }} />
          </div>
          <p className="mt-2 text-center text-sm text-[#A69FB2]">New code in {secondsLeft}s</p>
        </div>
        <div className="max-w-sm text-center lg:text-left">
          <h1 className="font-display text-4xl leading-tight text-[#F1CF72] sm:text-5xl">Scan to clock in or out</h1>
          <p className="mt-3 text-lg text-[#CFC8B8]">Open your phone camera, point it at the code, and tap the link. Scan again when you leave.</p>
          {latest.length ? (
            <ul className="mt-8 space-y-2 text-left">
              {latest.map((r) => (
                <li key={r.employee_id} className="flex items-center justify-between gap-4 rounded-xl bg-onyx-2 px-4 py-2.5">
                  <span className="font-semibold">{names.get(r.employee_id) || "Staff"}</span>
                  <span className="text-sm text-[#A69FB2]">
                    {r.check_out ? "Out" : "In"} {new Date(r.check_out || r.check_in).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })}
                    {!r.check_out && r.is_late ? " · late" : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <footer className="flex justify-end">
        <Button
          size="sm"
          variant="ghost"
          className="!text-[#A69FB2] hover:!bg-onyx-2"
          onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
        >
          <Maximize2 className="size-4" /> Full screen
        </Button>
      </footer>
    </main>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-onyx p-6 text-center text-[#FAF8F3]">
      <div className="max-w-sm">
        <CrownMark className="mx-auto size-14" eye="#17131F" />
        <h1 className="mt-4 font-display text-3xl">Door screen</h1>
        <div className="mt-2">{children}</div>
      </div>
    </main>
  );
}
