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

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const url = new URL(req.url);
  try {
    const c = await config();
    // The waiter page asks for the public key once the server has made it.
    if (url.searchParams.get("init") === "1") return Response.json({ ok: !!c.public });
    if (req.headers.get("x-dine-secret") !== c.secret) return new Response("forbidden", { status: 403 });

    const e = (await req.json()) as Event;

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
