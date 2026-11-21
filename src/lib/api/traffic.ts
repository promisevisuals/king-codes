import { rest } from "@/lib/api/core";

export type Traffic = {
  visitors_today: number;
  visitors_7d: number;
  visitors_30d: number;
  views_today: number;
  views_7d: number;
  views_30d: number;
  signups_today: number;
  signups_7d: number;
  signups_30d: number;
  signups_total: number;
  series: { day: string; visitors: number; views: number; signups: number }[] | null;
};

const KEY = "kc-visitor";

/** A random id this browser keeps for itself. No personal details are sent. */
function visitorId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      const raw = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      id = raw.replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

export function trackVisit() {
  if (typeof navigator !== "undefined" && navigator.webdriver) return;
  const id = visitorId();
  if (!id) return;
  void rest("rpc/king_codes_track_visit", { method: "POST", body: JSON.stringify({ p_visitor: id }) }).catch(() => undefined);
}

export const adminTraffic = () => rest<Traffic>("rpc/king_codes_admin_traffic", { method: "POST", body: "{}" });
