import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { usePlayApp } from "@/lib/playstore";
import clsx from "clsx";
import { Building2, CircleUserRound, FolderKanban, QrCode, ScanLine, ShieldCheck, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { useEffect } from "react";
import { AppIcon, Wordmark } from "@/components/brand";
import { UpgradeDialog } from "@/components/upgrade-dialog";
import { InstallPrompt, ShareAppButton } from "@/components/install-prompt";
import { useApp } from "@/lib/app-state";
import { SponsorSlot } from "@/components/sponsor-slot";
import { PvSignature } from "@/components/pv-brand";

export const Route = createFileRoute("/app")({ component: AppLayout });

type NavItem = { to: string; label: string; icon: LucideIcon; exact?: boolean; desktopOnly?: boolean };

const NAV: NavItem[] = [
  { to: "/app", label: "Create", icon: QrCode, exact: true },
  { to: "/app/scan", label: "Scan", icon: ScanLine },
  { to: "/app/codes", label: "My codes", icon: FolderKanban },
  { to: "/app/business", label: "Business", icon: Building2 },
  // On phones the bottom bar has room for five; table ordering opens from the Business page there.
  { to: "/app/dine", label: "Table ordering", icon: UtensilsCrossed, desktopOnly: true },
  { to: "/app/account", label: "Account", icon: CircleUserRound },
];

function useActive() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (item: NavItem) => (item.exact ? path === item.to || path === `${item.to}/` : path.startsWith(item.to));
}

function AppLayout() {
  const { session, plan, isAdmin, upgrade } = useApp();
  const play = usePlayApp();
  const isActive = useActive();
  const path = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (!("serviceWorker" in navigator) || window.location.protocol !== "https:") return;
    // When a new version is deployed, the new service worker takes over and the app reloads once,
    // so people who installed King Codes always get the latest features.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const onChange = () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => undefined);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onChange);
  }, []);

  const planLabel = isAdmin ? "Administrator" : plan === "business" ? "Business plan" : plan === "pro" ? "Pro plan" : "Free plan";

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      {/* Desktop sidebar: the one dark, royal surface in the app */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-onyx px-4 py-6 text-[#FAF8F3] lg:flex">
        <Link to="/" className="px-2">
          <Wordmark tone="ivory" />
        </Link>
        <nav aria-label="Main" className="mt-10 flex flex-col gap-1">
          {NAV.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={clsx(
                  "relative flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold transition",
                  active ? "bg-onyx-2 text-[#F1CF72]" : "text-[#CFC8B8] hover:bg-onyx-2 hover:text-[#FAF8F3]",
                )}
              >
                {active ? <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-gold" aria-hidden="true" /> : null}
                <item.icon className="size-5" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
          {isAdmin ? (
            <Link
              to="/app/admin"
              className={clsx(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold transition",
                isActive({ to: "/app/admin", label: "", icon: ShieldCheck }) ? "bg-onyx-2 text-[#F1CF72]" : "text-[#CFC8B8] hover:bg-onyx-2",
              )}
            >
              <ShieldCheck className="size-5" /> Admin
            </Link>
          ) : null}
        </nav>
        <div className="mt-6 px-1">
          <ShareAppButton tone="dark" />
        </div>
        <PvSignature tone="ivory" className="mt-auto mb-4 !justify-start px-2 text-left" />
        <div className="rounded-2xl bg-onyx-2 p-4">
          <p className="text-sm font-semibold text-[#FAF8F3]">{session ? planLabel : "Not signed in"}</p>
          <p className="mt-0.5 truncate text-xs text-[#A69FB2]">{session?.user.email || "Codes are free to make and download."}</p>
          {plan === "free" && !isAdmin && !play ? (
            <button
              type="button"
              onClick={() => upgrade("Logo QR codes, dynamic links and scan analytics")}
              className="mt-3 min-h-9 w-full rounded-lg bg-gold text-sm font-bold text-on-gold hover:brightness-105"
            >
              Upgrade to Pro
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="page-safe sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 pb-3 backdrop-blur lg:hidden">
        <Link to="/" className="flex items-center gap-2">
          <AppIcon className="size-8" />
          <span className="font-display text-lg text-ink">King Codes</span>
        </Link>
        <div className="flex items-center gap-2">
        <ShareAppButton label={false} />
        {isAdmin ? (
          <Link to="/app/admin" className="rounded-full bg-sunk px-3 py-1.5 text-sm font-semibold text-ink">
            Admin
          </Link>
        ) : plan === "free" ? (
          play ? null : (
            <button type="button" onClick={() => upgrade("Logo QR codes, dynamic links and scan analytics")} className="rounded-full bg-gold px-3 py-1.5 text-sm font-bold text-on-gold">
              Go Pro
            </button>
          )
        ) : (
          <span className="rounded-full bg-gold-soft px-3 py-1.5 text-sm font-bold text-gold-deep">{plan === "business" ? "Business" : "Pro"}</span>
        )}
        </div>
      </header>

      <main className="pb-tabbar min-w-0 px-4 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
          {!path.startsWith("/app/admin") ? <SponsorSlot className="mx-auto mt-10 max-w-2xl" /> : null}
          <PvSignature className="mt-10 lg:hidden" />
        </div>
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="tabbar-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pt-1.5 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.filter((n) => !n.desktopOnly).map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={clsx("flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold", active ? "text-ink" : "text-mute")}
              >
                <span className={clsx("grid h-8 w-14 place-items-center rounded-full transition", active && "bg-gold-soft text-gold-deep")}>
                  <item.icon className="size-5" aria-hidden="true" />
                </span>
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <UpgradeDialog />
      <InstallPrompt aboveTabBar />
    </div>
  );
}
