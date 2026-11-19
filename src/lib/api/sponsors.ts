import { rest } from "./core";

export type Sponsor = {
  id: string;
  title: string;
  body: string | null;
  cta: string;
  image_url: string | null;
  link_url: string;
  active: boolean;
  starts_at: string;
  ends_at: string;
  impressions: number;
  clicks: number;
  created_at: string;
};

export type AdSettings = { sponsor_weekly_ngn: number; ads_enabled: boolean };

export type SponsorRequest = {
  id: string;
  business_name: string;
  contact: string;
  link_url: string;
  message: string | null;
  weeks: number;
  amount: number;
  payment_reference: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

const SPONSOR_FIELDS = "id,title,body,cta,image_url,link_url,active,starts_at,ends_at,impressions,clicks,created_at";

let liveCache: { at: number; data: Promise<{ sponsors: Sponsor[]; settings: AdSettings }> } | null = null;

/** Live sponsors plus ad settings, cached for a minute so every slot on a page shares one request. */
export function getLiveAds() {
  if (liveCache && Date.now() - liveCache.at < 60_000) return liveCache.data;
  const now = new Date().toISOString();
  const data = Promise.all([
    rest<Sponsor[]>(`king_codes_sponsors?select=${SPONSOR_FIELDS}&active=is.true&starts_at=lte.${now}&ends_at=gt.${now}&order=created_at.desc&limit=20`),
    rest<AdSettings[]>("king_codes_ad_settings?select=sponsor_weekly_ngn,ads_enabled&limit=1"),
  ])
    .then(([sponsors, settings]) => ({ sponsors: sponsors ?? [], settings: settings?.[0] ?? { sponsor_weekly_ngn: 5000, ads_enabled: true } }))
    .catch(() => {
      liveCache = null;
      return { sponsors: [] as Sponsor[], settings: { sponsor_weekly_ngn: 5000, ads_enabled: true } };
    });
  liveCache = { at: Date.now(), data };
  return data;
}

export function trackSponsor(id: string, click: boolean) {
  return rest("rpc/king_codes_track_sponsor", { method: "POST", body: JSON.stringify({ p_id: id, p_click: click }) }).catch(() => undefined);
}

export async function getAdSettings(): Promise<AdSettings> {
  const rows = await rest<AdSettings[]>("king_codes_ad_settings?select=sponsor_weekly_ngn,ads_enabled&limit=1");
  return rows?.[0] ?? { sponsor_weekly_ngn: 5000, ads_enabled: true };
}

export async function submitSponsorRequest(input: {
  user_id: string | null;
  business_name: string;
  contact: string;
  link_url: string;
  message: string;
  weeks: number;
  amount: number;
  payment_reference: string;
}) {
  await rest("king_codes_sponsor_requests", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...input, message: input.message.trim() || null }),
  });
}

/* ---------- admin (row security allows these for administrators only) ---------- */

export function adminListSponsors() {
  return rest<Sponsor[]>(`king_codes_sponsors?select=${SPONSOR_FIELDS}&order=created_at.desc&limit=200`);
}

export function adminCreateSponsor(input: { title: string; body: string | null; cta: string; image_url: string | null; link_url: string; ends_at: string }) {
  return rest("king_codes_sponsors", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(input) });
}

export function adminUpdateSponsor(id: string, patch: Partial<Sponsor>) {
  return rest(`king_codes_sponsors?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(patch) });
}

export function adminDeleteSponsor(id: string) {
  return rest(`king_codes_sponsors?id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}

export function adminListSponsorRequests() {
  return rest<SponsorRequest[]>("king_codes_sponsor_requests?select=*&order=created_at.desc&limit=200");
}

export function adminSetSponsorRequest(id: string, status: SponsorRequest["status"]) {
  return rest(`king_codes_sponsor_requests?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status }) });
}

export function adminUpdateAdSettings(settings: AdSettings) {
  return rest("king_codes_ad_settings?id=eq.true", {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...settings, updated_at: new Date().toISOString() }),
  });
}
