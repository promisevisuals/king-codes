import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSession, getValidSession, onSessionChange, type KCSession } from "@/lib/api/core";
import { claimDevice, endThisSession, rememberLocked } from "@/lib/api/device";
import {
  DEFAULT_PRICES,
  effectivePlan,
  getBillingConfig,
  getSubscription,
  type KCBillingConfig,
  type Plan,
  type Subscription,
} from "@/lib/api/account";

type AppState = {
  ready: boolean;
  session: KCSession | null;
  subscription: Subscription | null;
  plan: Plan;
  isAdmin: boolean;
  /** Pro, Business or admin */
  isPro: boolean;
  /** Business or admin */
  isBusiness: boolean;
  prices: KCBillingConfig;
  pricesLive: boolean;
  refreshPlan: () => Promise<void>;
  upgrade: (feature: string, needs?: "pro" | "business") => void;
  upgradeFeature: { feature: string; needs: "pro" | "business" } | null;
  closeUpgrade: () => void;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<KCSession | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [prices, setPrices] = useState<KCBillingConfig>(DEFAULT_PRICES);
  const [pricesLive, setPricesLive] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<AppState["upgradeFeature"]>(null);

  useEffect(() => {
    setSession(getSession());
    setReady(true);
    void getValidSession().then((s) => setSession(s));
    const off = onSessionChange(setSession);
    getBillingConfig()
      .then((cfg) => {
        setPrices(cfg);
        setPricesLive(true);
      })
      .catch(() => setPricesLive(false));
    return off;
  }, []);

  const refreshPlan = useCallback(async () => {
    if (!getSession()) {
      setSubscription(null);
      return;
    }
    try {
      setSubscription(await getSubscription());
    } catch {
      setSubscription(null);
    }
  }, []);

  useEffect(() => {
    void refreshPlan();
  }, [session?.user.id, refreshPlan]);

  // One device per paid plan: keep this device's claim fresh, and step aside if another device holds it.
  useEffect(() => {
    if (!session?.user.id) return;
    let stopped = false;
    const check = async () => {
      const current = await getValidSession();
      if (stopped || !current || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      const result = await claimDevice(current.access_token);
      if (!result.ok) {
        rememberLocked(result);
        await endThisSession(current.access_token);
        if (typeof window !== "undefined") window.location.href = "/app/account";
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 4 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session?.user.id]);

  const value = useMemo<AppState>(() => {
    const isAdmin = session?.user.app_metadata?.role === "admin";
    const plan = session ? effectivePlan(subscription) : "free";
    return {
      ready,
      session,
      subscription,
      plan,
      isAdmin,
      isPro: isAdmin || plan === "pro" || plan === "business",
      isBusiness: isAdmin || plan === "business",
      prices,
      pricesLive,
      refreshPlan,
      upgrade: (feature, needs = "pro") => setUpgradeFeature({ feature, needs }),
      upgradeFeature,
      closeUpgrade: () => setUpgradeFeature(null),
    };
  }, [ready, session, subscription, prices, pricesLive, refreshPlan, upgradeFeature]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside AppStateProvider");
  return ctx;
}

export const naira = (n: number) => `₦${Number(n).toLocaleString("en-NG")}`;
