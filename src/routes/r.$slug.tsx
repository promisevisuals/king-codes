import { createFileRoute, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { resolveDynamicLink } from "@/lib/king-codes-api";

export const Route = createFileRoute("/r/$slug")({ component: DynamicRedirect });

function DynamicRedirect() {
  const { slug } = useParams({ from: "/r/$slug" });
  const [message, setMessage] = useState("Opening your link…");
  useEffect(() => {
    let cancelled = false;
    void resolveDynamicLink(slug).then(({ redirect_url }) => {
      if (!cancelled) window.location.replace(redirect_url);
    }).catch((error) => {
      if (!cancelled) setMessage(error instanceof Error ? error.message : "This link is unavailable.");
    });
    return () => { cancelled = true; };
  }, [slug]);
  return <main className="page-safe mx-auto flex min-h-screen w-full max-w-lg items-center justify-center px-4">
    <section className="w-full rounded-3xl border border-line bg-card p-6 text-center shadow-card">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">King Codes · Dynamic QR</p>
      <h1 className="mt-3 font-display text-2xl text-ink">{message.startsWith("Opening") ? "One moment" : "Link unavailable"}</h1>
      <p className="mt-2 text-sm text-mute">{message}</p>
      <a href="/" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 font-semibold text-on-accent">Go to King Codes</a>
    </section>
  </main>;
}
