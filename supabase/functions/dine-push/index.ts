/**
 * King Codes Dine: sends phone notifications to waiters and venue owners.
 * Called only by the database (triggers on new calls, new orders, "order ready", the nightly summary
 * and bank-detail changes), with a secret from the vault.
 * The notification signing key is created here on first use and kept in the vault; it never leaves the server.
 */
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

type Config = { secret: string; public: string | null; private: string | null };
let cfg: Config | null = null;

async function rpc<T>(fn: string, body: unknown = {}): Promise<T> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  const t = await r.text();
  return (t ? JSON.parse(t) : null) as T;
}

async function config(): Promise<Config> {
  if (cfg?.private) return cfg;
  let c = await rpc<Config>("kc_dine_push_config");
  if (!c.private) {
    const k = webpush.generateVAPIDKeys();
    await rpc("kc_dine_push_init", { p_public: k.publicKey, p_private: k.privateKey });
    c = await rpc<Config>("kc_dine_push_config");
  }
  webpush.setVapidDetails("mailto:uchepromiseok@gmail.com", c.public!, c.private!);
  cfg = c;
  return c;
}

type Waiter = { id: string; tables: string[] | null; notify: Record<string, boolean>; push: webpush.PushSubscription };
type Event = { org: string; table: string | null; kind: string; title: string; body: string; waiter: string | null; url?: string };

// Strong buzz for guests waiting on a person; shorter for kitchen updates.
const VIBRATE: Record<string, number[]> = {
  call: [400, 150, 400, 150, 400],
  ready: [250, 100, 250],
  new: [300, 120, 300],
  test: [200, 100, 200],
};

/* ───────── Email (Resend) ───────── */
const SITE = "https://kingcodes.promisevisuals.com";
const FROM = Deno.env.get("KING_CODES_EMAIL_FROM") || "King Codes <no-reply@beaconhillacademy.com.ng>";
const ADMIN = Deno.env.get("KING_CODES_ADMIN_EMAIL") || "uchepromiseok@gmail.com";
const PLAN: Record<string, string> = { starter: "Starter", standard: "Standard", premium: "Premium", trial: "free trial" };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const naira = (n: unknown) => "₦" + Number(n ?? 0).toLocaleString("en-NG");
const shell = (title: string, body: string, button?: { href: string; label: string }) =>
  `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;color:#17131f;line-height:1.5">` +
  `<p style="margin:0 0 4px;color:#9a7417;font-weight:bold">King Codes · Table ordering</p><h2 style="margin:0 0 16px">${title}</h2>${body}` +
  (button ? `<p style="margin:24px 0"><a href="${button.href}" style="background:#d4a63a;color:#17131f;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">${button.label}</a></p>` : "") +
  `<p style="color:#6b6577;font-size:13px;margin-top:28px">King Codes, a PromiseVisuals product.</p></div>`;

async function sendEmail(type: string, d: Record<string, unknown>) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { sent: false, error: "RESEND_API_KEY missing" };
  let to = String(d.to ?? "");
  let subject = "";
  let html = "";
  let text = "";
  const venue = esc(d.venue);
  const plan = PLAN[String(d.plan)] ?? esc(d.plan);
  if (type === "plan_request") {
    to = ADMIN;
    subject = `Table ordering payment · ${d.venue} · ${naira(d.amount)}`;
    html = shell(
      "New plan payment to check",
      `<p>Check your bank app for this transfer, then confirm it in Admin.</p><p><b>Venue:</b> ${venue}<br><b>Owner:</b> ${esc(d.owner) || "unknown"}<br><b>Plan:</b> ${plan} · ${esc(d.months)} month${d.months === 1 ? "" : "s"}${d.setup ? " + setup" : ""}<br><b>Amount:</b> ${naira(d.amount)}<br><b>Reference:</b> ${esc(d.reference)}<br><b>Sent:</b> ${esc(d.created_at)}</p>`,
      { href: `${SITE}/app/admin`, label: "Open Admin" },
    );
    text = `New plan payment to check\nVenue: ${d.venue}\nOwner: ${d.owner}\nPlan: ${plan}, ${d.months} month(s)${d.setup ? " + setup" : ""}\nAmount: ${naira(d.amount)}\nReference: ${d.reference}\nOpen ${SITE}/app/admin`;
  } else if (type === "plan_approved") {
    subject = `Your ${plan} plan is active · ${d.venue}`;
    html = shell(
      `Thank you. Your ${plan} plan is active.`,
      `<p>We received your payment of <b>${naira(d.amount)}</b> (reference ${esc(d.reference)}). Table ordering at <b>${venue}</b> is on the ${plan} plan until <b>${esc(d.until)}</b>.</p>`,
      { href: `${SITE}/app/dine`, label: "Open table ordering" },
    );
    text = `Your ${plan} plan is active at ${d.venue} until ${d.until}. Payment ${naira(d.amount)}, reference ${d.reference}.`;
  } else if (type === "plan_rejected") {
    subject = `We couldn't confirm your payment · ${d.venue}`;
    html = shell(
      "We couldn't confirm your payment yet",
      `<p>We couldn't find the transfer of <b>${naira(d.amount)}</b> with reference <b>${esc(d.reference)}</b> for ${venue}.</p>${d.note ? `<p><b>Note from King Codes:</b> ${esc(d.note)}</p>` : ""}<p>If you've paid, reply with your transfer receipt and we'll sort it out.</p>`,
      { href: `${SITE}/app/dine`, label: "See your plan" },
    );
    text = `We couldn't confirm your payment of ${naira(d.amount)} (reference ${d.reference}) for ${d.venue}. ${d.note ?? ""}`;
  } else if (type === "plan_ending") {
    const days = Number(d.days ?? 0);
    const trial = d.plan === "trial";
    subject = days > 0 ? `Your ${trial ? "free trial" : `${plan} plan`} ends in ${days} day${days === 1 ? "" : "s"} · ${d.venue}` : `Your ${trial ? "free trial" : `${plan} plan`} ends today · ${d.venue}`;
    html = shell(
      days > 0 ? `${trial ? "Your free trial" : `Your ${plan} plan`} ends in ${days} day${days === 1 ? "" : "s"}` : `${trial ? "Your free trial" : `Your ${plan} plan`} ends today`,
      `<p>Table ordering at <b>${venue}</b> ${days > 0 ? `runs until <b>${esc(d.until)}</b>` : "ends today"}. ${trial ? "Choose a plan to keep guests ordering from their tables." : "Renew to keep guests ordering from their tables."} Your menu, tables and reports stay safe either way.</p><p>Plans start at ₦15,000 a month per branch, with no commission on orders.</p>`,
      { href: `${SITE}/app/dine`, label: trial ? "Choose a plan" : "Renew" },
    );
    text = `${subject}. Open ${SITE}/app/dine to ${trial ? "choose a plan" : "renew"}.`;
  } else return { sent: false, error: "unknown email type" };
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { sent: false, error: "no recipient" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text, reply_to: ADMIN }),
  });
  if (!r.ok) console.error("resend failed", r.status, (await r.text()).slice(0, 300));
  return { sent: r.ok, status: r.status };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const url = new URL(req.url);
  try {
    const c = await config();
    // The waiter page asks for the public key once the server has made it.
    if (url.searchParams.get("init") === "1") return Response.json({ ok: !!c.public });
    if (req.headers.get("x-dine-secret") !== c.secret) return new Response("forbidden", { status: 403 });

    const e = (await req.json()) as Event & { data?: Record<string, unknown> };

    // Emails (Resend): plan payments for the King Codes admin, plan news and reminders for venue owners.
    if (e.kind.startsWith("email:")) return Response.json(await sendEmail(e.kind.slice(6), e.data ?? {}));

    // Owner / manager phones: end-of-day summary and security alerts.
    if (e.kind.startsWith("owner:")) {
      const r = await fetch(`${URL_}/rest/v1/kc_dine_owner_devices?select=id,push&org_id=eq.${e.org}`, { headers: H });
      const devices = (await r.json()) as { id: string; push: webpush.PushSubscription }[];
      const security = e.kind === "owner:security";
      let sent = 0;
      await Promise.all(
        devices.map(async (d) => {
          try {
            await webpush.sendNotification(
              d.push,
              JSON.stringify({ title: e.title, body: e.body, url: e.url ?? "/app/dine", tag: `kc-${e.kind}`, vibrate: security ? [400, 150, 400] : [200, 100, 200], urgent: security }),
              { TTL: 6 * 3600, urgency: security ? "high" : "normal" },
            );
            sent++;
          } catch (err) {
            const code = (err as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) await fetch(`${URL_}/rest/v1/kc_dine_owner_devices?id=eq.${d.id}`, { method: "DELETE", headers: H });
            else console.error("owner push failed", code, String(err).slice(0, 200));
          }
        }),
      );
      return Response.json({ sent, of: devices.length });
    }

    const group = e.kind.startsWith("call:") ? "call" : e.kind;
    const q = new URLSearchParams({ select: "id,tables,notify,push", org_id: `eq.${e.org}`, active: "eq.true", push: "not.is.null" });
    if (e.waiter) q.set("id", `eq.${e.waiter}`);
    const r = await fetch(`${URL_}/rest/v1/kc_dine_waiters?${q}`, { headers: H });
    const waiters = (await r.json()) as Waiter[];
    const want = group === "call" ? "calls" : group;
    const targets = waiters.filter(
      (w) => e.kind === "test" || ((w.notify?.[want] ?? true) && (!w.tables || !e.table || w.tables.includes(e.table))),
    );
    const key = await fetch(`${URL_}/rest/v1/kc_dine_venues?select=waiter_key&org_id=eq.${e.org}`, { headers: H }).then((x) => x.json());
    const page = `/w/${key?.[0]?.waiter_key ?? ""}`;

    let sent = 0;
    await Promise.all(
      targets.map(async (w) => {
        const payload = JSON.stringify({
          title: e.title,
          body: e.body,
          url: page,
          tag: e.kind === "test" ? "kc-test" : `kc-${group}-${e.table ?? "x"}-${Date.now() % 100000}`,
          vibrate: VIBRATE[group] ?? [300],
          urgent: group === "call",
        });
        try {
          await webpush.sendNotification(w.push, payload, { TTL: 300, urgency: "high" });
          sent++;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            // the phone unsubscribed or the browser data was cleared: stop trying
            await fetch(`${URL_}/rest/v1/kc_dine_waiters?id=eq.${w.id}`, { method: "PATCH", headers: H, body: JSON.stringify({ push: null }) });
          } else console.error("push failed", code, String(err).slice(0, 200));
        }
      }),
    );
    return Response.json({ sent, of: targets.length });
  } catch (err) {
    console.error(err);
    return new Response("error", { status: 500 });
  }
});
