import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/public-shell";
import { gateway } from "@/lib/api/core";
import { deviceLabel, isPreviewBot } from "@/lib/device";

/**
 * Dynamic QR redirect. Runs on the server so scanners are redirected instantly (no app download)
 * and the scan is recorded with coarse device and city from Vercel's edge headers.
 */
export const Route = createFileRoute("/r/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { slug: string } }) => {
        const gatewayUrl = import.meta.env.VITE_KING_CODES_GATEWAY as string | undefined;
        const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
        const slug = params.slug;
        if (!gatewayUrl || !anonKey || !/^[A-Za-z0-9_-]{8,24}$/.test(slug)) {
          return htmlResponse("Link unavailable", "This King Codes link is invalid.", 404);
        }
        const ua = request.headers.get("user-agent") || "";
        const decode = (v: string | null) => {
          try {
            return v ? decodeURIComponent(v) : "";
          } catch {
            return v || "";
          }
        };
        const meta = {
          device: deviceLabel(ua),
          country: request.headers.get("x-vercel-ip-country") || "",
          region: decode(request.headers.get("x-vercel-ip-country-region")),
          city: decode(request.headers.get("x-vercel-ip-city")),
        };
        try {
          const response = await fetch(gatewayUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: `Bearer ${anonKey}` },
            body: JSON.stringify({ action: "resolve-dynamic", slug, meta, preview: isPreviewBot(ua) }),
          });
          const data = (await response.json().catch(() => ({}))) as { redirect_url?: string; error?: string };
          if (response.ok && data.redirect_url && /^https?:\/\//i.test(data.redirect_url)) {
            return new Response(null, {
              status: 302,
              headers: { Location: data.redirect_url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
            });
          }
          return htmlResponse("Link unavailable", data.error || "This link is unavailable.", response.status === 404 ? 404 : 410);
        } catch {
          return htmlResponse("Try again", "We couldn't open this link right now. Scan the code again in a moment.", 503);
        }
      },
    },
  },
  component: DynamicRedirect,
});

function htmlResponse(title: string, message: string, status: number) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] || c);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · King Codes</title><link rel="icon" href="/favicon.svg"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF8F3;color:#17131F;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px}main{max-width:380px;text-align:center}img{width:64px;height:64px;border-radius:18px}h1{font:600 30px Georgia,serif;margin:20px 0 8px}p{color:#6B6577;margin:0}a{display:inline-block;margin-top:24px;background:#17131F;color:#FAF8F3;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600}</style></head><body><main><img src="/icon-192.png" alt=""><h1>${esc(title)}</h1><p>${esc(message)}</p><a href="/">Make your own QR code</a></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Client fallback (only used if the page is reached by in-app navigation). */
function DynamicRedirect() {
  const { slug } = Route.useParams();
  const [message, setMessage] = useState("");
  useEffect(() => {
    gateway<{ redirect_url: string }>("resolve-dynamic", { slug, meta: { device: deviceLabel(navigator.userAgent) } })
      .then((d) => window.location.replace(d.redirect_url))
      .catch((e) => setMessage(e instanceof Error ? e.message : "This link is unavailable."));
  }, [slug]);
  return (
    <PublicShell>
      <h1 className="font-display text-3xl text-ink">{message ? "Link unavailable" : "Opening…"}</h1>
      <p className="mt-2 text-mute">{message || "Taking you to the destination."}</p>
    </PublicShell>
  );
}
