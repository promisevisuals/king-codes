/**
 * King Codes Dine: guests order from a QR code on their table; staff see orders live on a dashboard.
 * Staff calls go through RLS (the organisation owner). Guest calls go through security-definer
 * functions keyed by the table's secret token, so guests can only see their own table.
 */
import { config, getValidSession, rest } from "./core";

export type DineVenue = {
  org_id: string;
  display_name: string;
  tagline: string | null;
  welcome: string | null;
  accent: string;
  logo_url: string | null;
  cover_url: string | null;
  currency: string;
  require_approval: boolean;
  require_open_table: boolean;
  ask_guest_name: boolean;
  ask_guest_phone: boolean;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  accepting_orders: boolean;
  accept_alert_min: number;
  serve_alert_min: number;
  station_key: string;
  waiter_key: string;
  translations?: Record<string, { welcome?: string; tagline?: string }>;
  guest_langs?: string[];
  rewards_on?: boolean;
  day_starts?: number;
  plan?: DinePlan;
  plan_until?: string | null;
  plan_note?: string | null;
  timezone?: string;
  summary_on?: boolean;
  summary_time?: string;
  earn_per?: number;
  point_value?: number;
  min_redeem?: number;
  birthday_treat?: string | null;
  bank_changed_at?: string | null;
};
export type DineTable = { id: string; org_id: string; name: string; token: string; active: boolean; sort: number };
export type DineItem = {
  id: string;
  org_id: string;
  category: string;
  name: string;
  description: string | null;
  price: number;
  photo_url: string | null;
  available: boolean;
  sort: number;
  station: Station;
  stock?: number | null;
  low_stock_at?: number;
  sold_out_auto?: boolean;
  translations?: Record<string, { name?: string; description?: string }>;
};
export type Station = "kitchen" | "bar";
export type OrderLine = { id: string; name: string; price: number; qty: number; note?: string | null; unavailable?: boolean };
export type OrderStatus = "pending" | "accepted" | "preparing" | "served" | "rejected";
export type DineOrder = {
  id: string;
  visit_id: string;
  table_id: string;
  items: OrderLine[];
  total: number;
  note: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  station_done?: Partial<Record<Station, string>>;
};
export type Payment = "unpaid" | "pos_requested" | "receipt_uploaded" | "paid";
export type DineVisit = {
  id: string;
  table_id: string;
  status: "open" | "closed";
  opened_by_staff: boolean;
  guest_name: string | null;
  guest_phone: string | null;
  payment: Payment;
  paid_method: string | null;
  paid_amount: number;
  discount?: number;
  points_discount?: number;
  manual_discount?: number;
  points_used?: number;
  discount_note?: string | null;
  member_id?: string | null;
  rating: number | null;
  review: string | null;
  opened_at: string;
  closed_at: string | null;
};
export type CallKind = "waiter" | "pos" | "receipt" | "cash" | "chase";
export type DineCall = { id: string; visit_id: string | null; table_id: string; kind: CallKind; done: boolean; created_at: string; claimed_by?: string | null; amount?: number | null; payment_id?: string | null };

const q = encodeURIComponent;
const json = (method: string, body: unknown, prefer?: string): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: prefer ? { Prefer: prefer } : undefined,
});

export const money = (n: number, currency = "₦") => `${currency}${Math.round(n).toLocaleString("en-NG")}`;

/** The address printed on each table's QR code. */
export function tableUrl(token: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://kingcodes.promisevisuals.com";
  return `${origin}/t/${token}`;
}

/** The secret link a kitchen or bar tablet opens. No sign-in needed; "New link" in the dashboard cancels it. */
export function stationUrl(key: string, station: Station | "all") {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://kingcodes.promisevisuals.com";
  return `${origin}/k/${key}?s=${station}`;
}

/* ───────── Staff (signed in, organisation owner) ───────── */

export async function getVenue(orgId: string) {
  const rows = await rest<DineVenue[]>(`kc_dine_venues?org_id=eq.${q(orgId)}&select=*`);
  return rows[0] ?? null;
}
/** Updates the venue's settings (managers can do this), or creates them the first time (owner only). */
export async function saveVenue(v: Partial<DineVenue> & { org_id: string; display_name: string }) {
  const body = { ...v, updated_at: new Date().toISOString() };
  const rows = await rest<{ org_id: string }[]>(`kc_dine_venues?org_id=eq.${q(v.org_id)}&select=org_id`, json("PATCH", body, "return=representation"));
  if (!rows?.length) await rest(`kc_dine_venues`, json("POST", body));
}

export const listTables = (orgId: string) => rest<DineTable[]>(`kc_dine_tables?org_id=eq.${q(orgId)}&select=*&order=sort.asc,created_at.asc`);
export async function addTables(orgId: string, names: string[], startSort = 0) {
  await rest(`kc_dine_tables`, json("POST", names.map((name, i) => ({ org_id: orgId, name, sort: startSort + i }))));
}
export const updateTable = (id: string, patch: Partial<Pick<DineTable, "name" | "active" | "sort">>) =>
  rest(`kc_dine_tables?id=eq.${q(id)}`, json("PATCH", patch));
export const deleteTable = (id: string) => rest(`kc_dine_tables?id=eq.${q(id)}`, { method: "DELETE" });

export const listItems = (orgId: string) => rest<DineItem[]>(`kc_dine_items?org_id=eq.${q(orgId)}&select=*&order=sort.asc,category.asc,name.asc`);
/** Saves a menu item and returns its id (new items get one from the server). */
export async function saveItem(item: Partial<DineItem> & { org_id: string; name: string; price: number }): Promise<string | undefined> {
  if (item.id) {
    await rest(`kc_dine_items?id=eq.${q(item.id)}`, json("PATCH", item));
    return item.id;
  }
  const rows = await rest<{ id: string }[]>(`kc_dine_items?select=id`, json("POST", item, "return=representation"));
  return rows?.[0]?.id;
}
export const deleteItem = (id: string) => rest(`kc_dine_items?id=eq.${q(id)}`, { method: "DELETE" });

// Every visit column except the receipt photo, which is only downloaded when someone opens it.
const VISIT_COLS = "id,table_id,status,opened_by_staff,guest_name,guest_phone,payment,paid_method,paid_amount,discount,points_discount,manual_discount,points_used,discount_note,member_id,rating,review,opened_at,closed_at";

/** Everything the live board needs: open visits, their orders and open calls. */
export async function liveBoard(orgId: string) {
  const [visits, calls] = await Promise.all([
    rest<DineVisit[]>(`kc_dine_visits?org_id=eq.${q(orgId)}&status=eq.open&select=${VISIT_COLS}&order=opened_at.asc`),
    rest<DineCall[]>(`kc_dine_calls?org_id=eq.${q(orgId)}&done=eq.false&select=*&order=created_at.asc`),
  ]);
  const ids = visits.map((v) => v.id);
  const orders = ids.length
    ? await rest<DineOrder[]>(`kc_dine_orders?visit_id=in.(${ids.map(q).join(",")})&select=*&order=created_at.asc`)
    : [];
  return { visits, orders, calls };
}
export const setOrderStatus = (id: string, status: OrderStatus) =>
  rest(`kc_dine_orders?id=eq.${q(id)}`, json("PATCH", { status, updated_at: new Date().toISOString() }));
/**
 * An item ran out after the guest ordered it: mark that line as finished, take it off the order total,
 * and (optionally) switch the item to sold out on the menu so nobody else can order it.
 */
export async function markLineFinished(order: DineOrder, index: number, alsoSoldOut: boolean) {
  const items = order.items.map((l, i) => (i === index ? { ...l, unavailable: true } : l));
  const total = items.reduce((n, l) => n + (l.unavailable ? 0 : l.price * l.qty), 0);
  const allGone = items.every((l) => l.unavailable);
  await rest(`kc_dine_orders?id=eq.${q(order.id)}`, json("PATCH", { items, total, ...(allGone ? { status: "rejected" } : {}), updated_at: new Date().toISOString() }));
  const line = order.items[index];
  if (alsoSoldOut && line) await rest(`kc_dine_items?id=eq.${q(line.id)}`, json("PATCH", { available: false }));
}
/** Makes a new kitchen/bar screen link. Screens still on the old link stop working. */
export async function resetStationKey(orgId: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const station_key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
  await rest(`kc_dine_venues?org_id=eq.${q(orgId)}`, json("PATCH", { station_key }));
  return station_key;
}
/** Gives a table a new secret code. The old printed card stops working at once. */
export async function resetTableCode(id: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
  await rest(`kc_dine_tables?id=eq.${q(id)}`, json("PATCH", { token }));
}
export const finishCall = (id: string) => rest(`kc_dine_calls?id=eq.${q(id)}`, json("PATCH", { done: true }));
export async function openTable(orgId: string, tableId: string) {
  await rest(`kc_dine_visits`, json("POST", { org_id: orgId, table_id: tableId, opened_by_staff: true }));
}
/** Marks whatever is still unpaid on the bill as paid (parts already paid stay as they are). */
export const markPaid = (visitId: string, method: string) => rest(`rpc/kc_dine_staff_pay_rest`, json("POST", { p_visit: visitId, p_method: method }));

/* Parts of a bill (split payments) */
export type PayMethod = "pos" | "cash" | "transfer";
export type PayPart = {
  id: string;
  amount: number;
  method: PayMethod;
  status: "requested" | "receipt" | "paid" | "cancelled";
  split: "full" | "even" | "items" | "amount";
  label: string | null;
  payer: string | null;
  items: { o: string; i: number; q: number }[] | null;
  created_at?: string;
  paid_at?: string | null;
};
export const listPayments = (visitId: string) =>
  rest<PayPart[]>(`kc_dine_payments?visit_id=eq.${q(visitId)}&status=neq.cancelled&select=id,amount,method,status,split,label,payer,items,created_at,paid_at&order=created_at.asc`);
export async function getPaymentReceipt(id: string) {
  const rows = await rest<{ receipt_image: string | null }[]>(`kc_dine_payments?id=eq.${q(id)}&select=receipt_image`);
  return rows[0]?.receipt_image ?? null;
}
export const staffPayment = (id: string, action: "paid" | "cancel" | "unpaid", method?: PayMethod) =>
  rest(`rpc/kc_dine_staff_payment`, json("POST", { p_payment: id, p_action: action, p_method: method ?? null }));
export async function closeVisit(visitId: string) {
  await rest(`kc_dine_visits?id=eq.${q(visitId)}`, json("PATCH", { status: "closed", closed_at: new Date().toISOString() }));
  await rest(`kc_dine_calls?visit_id=eq.${q(visitId)}`, json("PATCH", { done: true }));
}
export async function getReceipt(visitId: string) {
  const rows = await rest<{ receipt_image: string | null }[]>(`kc_dine_visits?id=eq.${q(visitId)}&select=receipt_image`);
  return rows[0]?.receipt_image ?? null;
}

/** Today's (or any day's) closed and open visits with their orders, for the summary and reviews. */
export async function dayReport(orgId: string, fromIso: string) {
  const [orders, visits] = await Promise.all([
    rest<DineOrder[]>(`kc_dine_orders?org_id=eq.${q(orgId)}&created_at=gte.${q(fromIso)}&select=*&order=created_at.asc`),
    rest<DineVisit[]>(`kc_dine_visits?org_id=eq.${q(orgId)}&opened_at=gte.${q(fromIso)}&select=${VISIT_COLS}&order=opened_at.desc`),
  ]);
  return { orders, visits };
}
export const recentReviews = (orgId: string) =>
  rest<DineVisit[]>(`kc_dine_visits?org_id=eq.${q(orgId)}&rating=not.is.null&select=${VISIT_COLS}&order=opened_at.desc&limit=30`);

/* ───────── Guests (no sign-in, by table token) ───────── */

export type GuestView = {
  venue: {
    name: string;
    tagline: string | null;
    welcome: string | null;
    accent: string;
    logo_url: string | null;
    cover_url: string | null;
    currency: string;
    accepting: boolean;
    ask_name: boolean;
    ask_phone: boolean;
    needs_open: boolean;
    serve_min?: number;
    bank: { bank: string | null; name: string | null; number: string } | null;
    tr?: Record<string, { welcome?: string; tagline?: string }> | null;
    langs?: string[];
    vid?: string;
    rid?: string;
    rewards?: { earn_per: number; point_value: number; min_redeem: number } | null;
    offers?: GuestOffer[];
  };
  table: { name: string };
  items: (Omit<DineItem, "org_id" | "sort" | "stock" | "low_stock_at" | "sold_out_auto" | "translations"> & {
    left?: number | null;
    tr?: Record<string, { name?: string; description?: string }> | null;
  })[];
  visit: null | {
    id: string;
    payment: Payment;
    opened_by_staff: boolean;
    rated: boolean;
    total: number;
    paid?: number;
    discount?: number;
    points_used?: number;
    discount_note?: string | null;
    payments?: Omit<PayPart, "created_at" | "paid_at">[];
    orders: Pick<DineOrder, "id" | "items" | "total" | "status" | "note" | "created_at">[];
    open_calls: CallKind[];
  };
};

export const guestView = (token: string) => rest<GuestView>(`rpc/kc_dine_guest_view`, json("POST", { p_token: token }));
export const placeOrder = (token: string, items: { id: string; qty: number; note?: string }[], extra: { note?: string; device?: string; name?: string; phone?: string }) =>
  rest<{ order_id: string; total: number }>(
    `rpc/kc_dine_place_order`,
    json("POST", { p_token: token, p_items: items, p_note: extra.note || null, p_device: extra.device || null, p_name: extra.name || null, p_phone: extra.phone || null }),
  );
export const guestCall = (token: string, kind: "waiter" | "pos" | "cash" | "chase") => rest(`rpc/kc_dine_guest_call`, json("POST", { p_token: token, p_kind: kind }));
export const uploadReceipt = (token: string, image: string) => rest(`rpc/kc_dine_upload_receipt`, json("POST", { p_token: token, p_image: image }));
export const rateVisit = (token: string, visitId: string, rating: number, review?: string) =>
  rest(`rpc/kc_dine_rate`, json("POST", { p_token: token, p_visit: visitId, p_rating: rating, p_review: review || null }));

/** Shrinks a photo of a receipt before sending (long side 1400px, JPEG). */
export function shrinkImage(file: File, maxSide = 1400, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a picture we can read."));
    };
    img.src = url;
  });
}

/* ───────── Kitchen and bar screens (secret link, no sign-in) ───────── */

export type StationTicket = {
  id: string;
  status: "accepted" | "preparing";
  note: string | null;
  created_at: string;
  station_done: Partial<Record<Station, string>>;
  table: string;
  guest: string | null;
  lines: { name: string; qty: number; note: string | null; station: Station }[];
};
export type StationView = { venue: { name: string; serve_min: number }; orders: StationTicket[]; low?: { name: string; stock: number }[] };
export const stationView = (key: string, station: Station | "all") =>
  rest<StationView>(`rpc/kc_dine_station_view`, json("POST", { p_key: key, p_station: station }));
export const stationMark = (key: string, order: string, station: Station, action: "start" | "ready" | "undo") =>
  rest(`rpc/kc_dine_station_mark`, json("POST", { p_key: key, p_order: order, p_station: station, p_action: action }));

/* ───────── Waiters' phones (each waiter's own secret token, no password) ───────── */

export function waiterUrl(key: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://kingcodes.promisevisuals.com";
  return `${origin}/w/${key}`;
}
export type StaffWaiter = { id: string; name: string; tables: string[] | null; notify: Record<string, boolean>; active: boolean; last_seen: string | null; created_at: string };
export const listWaiters = (orgId: string) =>
  rest<StaffWaiter[]>(`kc_dine_waiters?org_id=eq.${q(orgId)}&active=eq.true&select=id,name,tables,notify,active,last_seen,created_at&order=created_at.asc`);
export const removeWaiter = (id: string) => rest(`kc_dine_waiters?id=eq.${q(id)}`, json("PATCH", { active: false }));
export async function resetWaiterKey(orgId: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const waiter_key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
  await rest(`kc_dine_venues?org_id=eq.${q(orgId)}`, json("PATCH", { waiter_key }));
}

export type WaiterView = {
  venue: { name: string; currency: string; require_approval: boolean; serve_min: number; accept_min: number };
  me: { id: string; name: string; tables: string[] | null; notify: { calls: boolean; ready: boolean; new: boolean }; has_push: boolean };
  tables: { id: string; name: string; bill: number; payment: Payment | null; open: boolean }[];
  calls: { id: string; table_id: string; kind: CallKind; created_at: string; claimed_by: string | null; amount?: number | null }[];
  orders: { id: string; table_id: string; status: OrderStatus; note: string | null; created_at: string; ready: boolean; items: { name: string; qty: number; note: string | null }[] }[];
};
const r = (fn: string, body: unknown) => rest(`rpc/${fn}`, json("POST", body));
export const waiterJoin = (key: string, name: string) => r("kc_dine_waiter_join", { p_key: key, p_name: name }) as Promise<string>;
export const waiterView = (token: string) => r("kc_dine_waiter_view", { p_token: token }) as Promise<WaiterView>;
export const waiterSave = (token: string, name: string, tables: string[] | null, notify: WaiterView["me"]["notify"]) =>
  r("kc_dine_waiter_save", { p_token: token, p_name: name, p_tables: tables, p_notify: notify });
export const waiterPushSub = (token: string, sub: PushSubscriptionJSON | null) => r("kc_dine_waiter_push_sub", { p_token: token, p_sub: sub });
export const waiterTest = (token: string) => r("kc_dine_waiter_test", { p_token: token });
export const waiterAct = (token: string, action: "claim" | "done" | "accept" | "reject" | "served", id: string) =>
  r("kc_dine_waiter_act", { p_token: token, p_action: action, p_id: id });
export const pushPublicKey = () => r("kc_dine_push_public_key", {}) as Promise<string | null>;

export const guestPay = (
  token: string,
  p: { method: PayMethod; split: PayPart["split"]; amount?: number; items?: PayPart["items"]; label?: string; payer?: string; receipt?: string },
) =>
  rest<string>(`rpc/kc_dine_guest_pay`, json("POST", {
    p_token: token, p_method: p.method, p_split: p.split, p_amount: p.amount ?? null, p_items: p.items ?? null,
    p_label: p.label ?? null, p_payer: p.payer ?? null, p_receipt: p.receipt ?? null,
  }));
export const guestCancelPayment = (token: string, id: string) => rest(`rpc/kc_dine_guest_cancel_payment`, json("POST", { p_token: token, p_payment: id }));

/** What is paid, waiting and still left on a bill. */
export function billSums(total: number, parts: { amount: number; status: string }[]) {
  const paid = parts.filter((p) => p.status === "paid").reduce((n, p) => n + p.amount, 0);
  const waiting = parts.filter((p) => p.status === "requested" || p.status === "receipt").reduce((n, p) => n + p.amount, 0);
  return { paid, waiting, left: Math.max(0, total - paid - waiting) };
}

/* ───────── Stock ───────── */

export type StockReason = "start" | "order" | "rejected" | "finished" | "restock" | "count" | "adjust" | "stop";
export type StockMove = { id: number; item_id: string; change: number; after: number | null; reason: StockReason; order_id: string | null; note: string | null; created_at: string };
/** start/adjust: set the number · add: a delivery arrived · count: what is actually on the shelf · stop: stop counting */
export const stockSet = (itemId: string, mode: "set" | "add" | "count" | "stop", qty?: number, note?: string) =>
  rest<{ stock: number | null; change?: number }>(`rpc/kc_dine_stock_set`, json("POST", { p_item: itemId, p_mode: mode, p_qty: qty ?? null, p_note: note ?? null }));
export const stockMoves = (orgId: string, sinceIso: string, itemId?: string) =>
  rest<StockMove[]>(
    `kc_dine_stock_log?org_id=eq.${q(orgId)}&created_at=gte.${q(sinceIso)}${itemId ? `&item_id=eq.${q(itemId)}` : ""}&select=id,item_id,change,after,reason,order_id,note,created_at&order=created_at.desc&limit=${itemId ? 60 : 2000}`,
  );

/* ───────── Menu photos (Supabase Storage, public bucket "dine-photos", folder = venue id) ───────── */

/** Shrinks a photo on the phone (max 800px, WebP) and uploads it. Returns the public link. */
export async function uploadMenuPhoto(orgId: string, file: File): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("That picture couldn't be prepared."))), "image/webp", 0.78);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a picture we can read."));
    };
    img.src = url;
  });
  const isWebp = blob.type === "image/webp"; // older iPhones make JPEG instead
  const path = `${orgId}/${crypto.randomUUID()}.${isWebp ? "webp" : "jpg"}`;
  const { url, key } = config();
  const session = await getValidSession();
  if (!session) throw new Error("Sign in again to upload photos.");
  const res = await fetch(`${url}/storage/v1/object/dine-photos/${path}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, "Content-Type": blob.type || "image/jpeg", "Cache-Control": "max-age=31536000" },
    body: blob,
  });
  if (!res.ok) throw new Error(res.status === 413 ? "That photo is too big. Try another." : "The photo didn't upload. Please try again.");
  return `${url}/storage/v1/object/public/dine-photos/${path}`;
}

/* ───────── Rewards ───────── */

export type GuestOffer = { id: string; title: string; details: string | null; members_only: boolean; until: string | null };
export type MemberCard = {
  missing?: boolean;
  name: string | null;
  points: number;
  visits: number;
  value: number;
  linked_here: boolean;
  earned_here: number;
  used_here: number;
  birthday: boolean;
  birthday_treat: string | null;
  offers: GuestOffer[];
};
const cardKey = (vid: string) => `kc-dine-card-${vid}`;
export function savedCard(vid: string | undefined): string | null {
  if (!vid) return null;
  try {
    return localStorage.getItem(cardKey(vid));
  } catch {
    return null;
  }
}
export function saveCard(vid: string, token: string | null) {
  try {
    if (token) localStorage.setItem(cardKey(vid), token);
    else localStorage.removeItem(cardKey(vid));
  } catch {
    /* private mode */
  }
}
export function cardUrl(vid: string, token: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://kingcodes.promisevisuals.com";
  return `${origin}/card/${vid}/${token}`;
}
export const memberJoin = (token: string, p: { name?: string; phone?: string; offers_ok?: boolean; birth_month?: number | null; birth_day?: number | null }) =>
  rest<string>(`rpc/kc_dine_member_join`, json("POST", { p_token: token, p_name: p.name ?? null, p_phone: p.phone ?? null, p_offers_ok: !!p.offers_ok, p_birth_month: p.birth_month ?? null, p_birth_day: p.birth_day ?? null }));
export const memberView = (token: string, card: string) => rest<MemberCard | null>(`rpc/kc_dine_member_view`, json("POST", { p_token: token, p_card: card }));
export const memberRedeem = (token: string, card: string, points?: number) =>
  rest<{ points: number; amount: number }>(`rpc/kc_dine_member_redeem`, json("POST", { p_token: token, p_card: card, p_points: points ?? null }));

// Manager
export type Member = { id: string; name: string | null; phone: string | null; offers_ok: boolean; birth_month: number | null; birth_day: number | null; points: number; visits: number; spent: number; last_visit: string | null; created_at: string };
export const listMembers = (orgId: string) =>
  rest<Member[]>(`kc_dine_members?org_id=eq.${q(orgId)}&select=id,name,phone,offers_ok,birth_month,birth_day,points,visits,spent,last_visit,created_at&order=last_visit.desc.nullslast&limit=2000`);
export const adjustPoints = (memberId: string, change: number, note: string) => rest<number>(`rpc/kc_dine_staff_adjust_points`, json("POST", { p_member: memberId, p_change: change, p_note: note }));
export const staffDiscount = (visitId: string, amount: number, note: string) => rest(`rpc/kc_dine_staff_discount`, json("POST", { p_visit: visitId, p_amount: amount, p_note: note }));
export const refundPoints = (visitId: string) => rest(`rpc/kc_dine_staff_refund_points`, json("POST", { p_visit: visitId }));
export type Offer = { id: string; org_id: string; title: string; details: string | null; days: number[] | null; starts: string | null; ends: string | null; members_only: boolean; active: boolean };
export const listOffers = (orgId: string) => rest<Offer[]>(`kc_dine_offers?org_id=eq.${q(orgId)}&select=*&order=created_at.asc`);
export async function saveOffer(o: Partial<Offer> & { org_id: string; title: string }) {
  if (o.id) await rest(`kc_dine_offers?id=eq.${q(o.id)}`, json("PATCH", o));
  else await rest(`kc_dine_offers`, json("POST", o));
}
export const deleteOffer = (id: string) => rest(`kc_dine_offers?id=eq.${q(id)}`, { method: "DELETE" });

/* ───────── Owner reports ───────── */

export const dayWindow = async (orgId: string, day: string) =>
  (await rest<{ from_ts: string; to_ts: string }[] | { from_ts: string; to_ts: string }>(`rpc/kc_dine_day_window`, json("POST", { p_org: orgId, p_day: day })));
export type ReportCall = { id: string; table_id: string; kind: CallKind; created_at: string; claimed_by: string | null; claimed_at: string | null };
export type ReportPayment = { id: string; visit_id: string; amount: number; method: PayMethod; status: string; paid_at: string | null };
/** Everything the owner report needs for a time window (orders by when they were placed). */
export async function reportData(orgId: string, fromIso: string, toIso: string) {
  const range = `created_at=gte.${q(fromIso)}&created_at=lt.${q(toIso)}`;
  const [orders, visits, calls, stock, items, tables] = await Promise.all([
    rest<DineOrder[]>(`kc_dine_orders?org_id=eq.${q(orgId)}&${range}&select=id,visit_id,table_id,items,total,note,status,created_at,updated_at,station_done&order=created_at.asc&limit=20000`),
    rest<DineVisit[]>(`kc_dine_visits?org_id=eq.${q(orgId)}&opened_at=gte.${q(fromIso)}&opened_at=lt.${q(toIso)}&select=${VISIT_COLS}&order=opened_at.asc&limit=20000`),
    rest<ReportCall[]>(`kc_dine_calls?org_id=eq.${q(orgId)}&${range}&select=id,table_id,kind,created_at,claimed_by,claimed_at&limit=20000`),
    rest<StockMove[]>(`kc_dine_stock_log?org_id=eq.${q(orgId)}&${range}&reason=eq.count&select=id,item_id,change,after,reason,order_id,note,created_at&limit=5000`),
    listItems(orgId),
    listTables(orgId),
  ]);
  const ids = visits.map((v) => v.id);
  const payments: ReportPayment[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    payments.push(...(await rest<ReportPayment[]>(`kc_dine_payments?visit_id=in.(${chunk.map(q).join(",")})&status=eq.paid&select=id,visit_id,amount,method,status,paid_at`)));
  }
  return { orders, visits, calls, stock, items, tables, payments };
}
export type OwnerDevice = { id: string; label: string | null; created_at: string; push: { endpoint: string } };
export const listOwnerDevices = (orgId: string) => rest<OwnerDevice[]>(`kc_dine_owner_devices?org_id=eq.${q(orgId)}&select=id,label,created_at,push`);
export const addOwnerDevice = (orgId: string, push: PushSubscriptionJSON, label: string) =>
  rest(`kc_dine_owner_devices`, json("POST", { org_id: orgId, push, label }, "resolution=ignore-duplicates"));
export const removeOwnerDevice = (id: string) => rest(`kc_dine_owner_devices?id=eq.${q(id)}`, { method: "DELETE" });
export const sendTestSummary = (orgId: string) => rest<string>(`rpc/kc_dine_send_test_summary`, json("POST", { p_org: orgId }));

/* ───────── Branches ───────── */

export type MyVenue = { org_id: string; name: string; role: "owner" | "manager"; group_id: string | null; group_name: string | null; shared_rewards: boolean };
export const myVenues = () => rest<MyVenue[]>(`rpc/kc_dine_my_venues`, json("POST", {}));
export type BranchOverview = {
  org_id: string;
  name: string;
  currency: string;
  accepting: boolean;
  role: "owner" | "manager";
  open_tables: number;
  orders_waiting: number;
  calls_waiting: number;
  low_stock: number;
  today: { sales: number; bills: number; paid: number; unpaid: number; unpaid_bills: number; rating: number | null; by_method: Record<string, number>; top: { name: string; qty: number } | null };
  week: { day: string; sales: number }[];
};
export const branchesOverview = () => rest<BranchOverview[]>(`rpc/kc_dine_branches_overview`, json("POST", {}));
export type BranchManager = { id: string; org_id: string; email: string; name: string | null; created_at: string };
export const listManagers = (orgId: string) => rest<BranchManager[]>(`kc_dine_managers?org_id=eq.${q(orgId)}&select=id,org_id,email,name,created_at&order=created_at.asc`);
export const addManager = (orgId: string, email: string, name: string) =>
  rest(`kc_dine_managers`, json("POST", { org_id: orgId, email: email.trim().toLowerCase(), name: name.trim() || null }));
export const removeManager = (id: string) => rest(`kc_dine_managers?id=eq.${q(id)}`, { method: "DELETE" });
export type Brand = { id: string; name: string; shared_rewards: boolean };
export const listBrands = () => rest<Brand[]>(`kc_dine_groups?select=id,name,shared_rewards&order=created_at.asc`);
export async function createBrand(name: string, shared: boolean) {
  const rows = await rest<Brand[]>(`kc_dine_groups?select=id,name,shared_rewards`, json("POST", { name, shared_rewards: shared }, "return=representation"));
  return rows[0]!;
}
export const updateBrand = (id: string, patch: Partial<Brand>) => rest(`kc_dine_groups?id=eq.${q(id)}`, json("PATCH", patch));
export const setVenueBrand = (orgId: string, groupId: string | null) => rest(`kc_dine_venues?org_id=eq.${q(orgId)}`, json("PATCH", { group_id: groupId }));
export const copyMenu = (fromOrg: string, toOrg: string, updatePrices: boolean) =>
  rest<{ added: number; updated: number }>(`rpc/kc_dine_copy_menu`, json("POST", { p_from: fromOrg, p_to: toOrg, p_update_prices: updatePrices }));

/* ───────── Plans ───────── */

export type DinePlan = "trial" | "starter" | "standard" | "premium";
export type EffectivePlan = DinePlan | "expired";
export type DineFeature = "ordering" | "stations" | "stock" | "rewards" | "reports" | "photos" | "waiters_unlimited" | "branches";
/** Same rules as kc_dine_has on the server (the server always has the final say). */
export function planHas(plan: EffectivePlan | null | undefined, feature: DineFeature) {
  if (plan === "trial" || plan === "premium") return true;
  if (plan === "standard") return feature !== "branches";
  if (plan === "starter") return feature === "ordering";
  return false;
}
export const PLAN_NAMES: Record<EffectivePlan, string> = { trial: "Free trial", starter: "Starter", standard: "Standard", premium: "Premium", expired: "Ended" };
export const planNeeded = (f: DineFeature): DinePlan => (f === "branches" ? "premium" : f === "ordering" ? "starter" : "standard");
export type DinePricing = { starter: number; standard: number; premium: number; extra_branch: number; setup_fee: number; trial_days: number; yearly_months_paid: number; grace_days: number };
export async function getPricing() {
  const rows = await rest<DinePricing[]>(`kc_dine_pricing?id=eq.1&select=starter,standard,premium,extra_branch,setup_fee,trial_days,yearly_months_paid,grace_days`);
  return rows[0] ?? { starter: 15000, standard: 30000, premium: 55000, extra_branch: 25000, setup_fee: 30000, trial_days: 14, yearly_months_paid: 10, grace_days: 3 };
}
export const savePricing = (p: Partial<DinePricing>) => rest(`kc_dine_pricing?id=eq.1`, json("PATCH", { ...p, updated_at: new Date().toISOString() }));
export const effectivePlan = (orgId: string) => rest<EffectivePlan>(`rpc/kc_dine_plan`, json("POST", { p_org: orgId }));
export type Quote = { monthly: number; paid_months: number; months: number; setup: number; extra_branch: boolean; total: number; reference?: string };
export const planQuote = (orgId: string, plan: DinePlan, months: number, setup: boolean) =>
  rest<Quote>(`rpc/kc_dine_quote`, json("POST", { p_org: orgId, p_plan: plan, p_months: months, p_setup: setup }));
export const requestPlan = (orgId: string, plan: DinePlan, months: number, setup: boolean) =>
  rest<Quote & { reference: string }>(`rpc/kc_dine_request_plan`, json("POST", { p_org: orgId, p_plan: plan, p_months: months, p_setup: setup }));
export type PlanRequest = { id: string; plan: DinePlan; months: number; amount: number; reference: string; status: "pending" | "approved" | "rejected"; admin_note: string | null; created_at: string };
export const myPlanRequests = (orgId: string) =>
  rest<PlanRequest[]>(`kc_dine_plan_requests?org_id=eq.${q(orgId)}&select=id,plan,months,amount,reference,status,admin_note,created_at&order=created_at.desc&limit=10`);
/** New venue for table ordering (its own 14-day trial; no King Codes Business needed). */
export async function createDineVenueOrg(name: string) {
  const rows = await rest<{ id: string; name: string }[]>(`king_codes_organisations?select=id,name`, json("POST", { name, kind: "dine" }, "return=representation"));
  return rows[0]!;
}
// Admin
export type AdminDine = {
  requests: { id: string; org_id: string; venue: string; owner: string | null; plan: DinePlan; months: number; amount: number; setup: boolean; reference: string; status: string; created_at: string }[];
  venues: { org_id: string; venue: string; owner: string | null; plan: DinePlan; effective: EffectivePlan; until: string | null; note: string | null; tables: number; orders_30d: number }[];
};
export const adminDine = () => rest<AdminDine>(`rpc/kc_dine_admin_overview`, json("POST", {}));
export const adminDecide = (id: string, approve: boolean, note: string) => rest(`rpc/kc_dine_admin_decide`, json("POST", { p_request: id, p_approve: approve, p_note: note }));
export const adminSetPlan = (orgId: string, plan: DinePlan, until: string | null, note: string) =>
  rest(`rpc/kc_dine_admin_set_plan`, json("POST", { p_org: orgId, p_plan: plan, p_until: until, p_note: note }));
