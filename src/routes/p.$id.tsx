import { createFileRoute, Link } from "@tanstack/react-router";
import clsx from "clsx";
import { ExternalLink, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { AppIcon } from "@/components/brand";
import { Spinner } from "@/components/ui";
import { getPublicPage, type PublicPage } from "@/lib/api/codes";
import { intlDigits } from "@/lib/qr/content";

export const Route = createFileRoute("/p/$id")({ component: PublicPageView });

const THEMES = {
  royal: { bg: "bg-[#17131F]", text: "text-[#FAF8F3]", sub: "text-[#CFC8B8]", card: "bg-[#221C2D] hover:bg-[#2C2638]", accent: "text-[#F1CF72]", line: "border-[#2C2638]" },
  ivory: { bg: "bg-[#FAF8F3]", text: "text-[#17131F]", sub: "text-[#6B6577]", card: "bg-white shadow-[0_0_0_1px_rgba(23,19,31,0.08)] hover:bg-[#F3F0E8]", accent: "text-[#9A7417]", line: "border-[#E7E1D4]" },
  emerald: { bg: "bg-[#06402B]", text: "text-[#F2FBF6]", sub: "text-[#B8D9C8]", card: "bg-[#0B5239] hover:bg-[#0F6346]", accent: "text-[#F1CF72]", line: "border-[#0F6346]" },
} as const;

function PublicPageView() {
  const { id } = Route.useParams();
  const [data, setData] = useState<{ label: string; page: PublicPage } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getPublicPage(id)
      .then((d) => {
        setData(d);
        document.title = d.page.title;
      })
      .catch((e) => setError(e instanceof Error ? e.message : "This page isn't available."));
  }, [id]);

  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center bg-paper p-6 text-center">
        <div>
          <h1 className="font-display text-3xl text-ink">Page unavailable</h1>
          <p className="mt-2 text-mute">{error}</p>
        </div>
      </main>
    );
  }
  if (!data) return <Spinner />;

  const { page } = data;
  const t = THEMES[page.theme] ?? THEMES.royal;
  const wa = page.whatsapp ? intlDigits(page.whatsapp) : "";
  const initials = page.title
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <main className={clsx("page-safe min-h-dvh px-5", t.bg, t.text)}>
      <div className="mx-auto max-w-md pb-28 pt-8">
        <header className="text-center">
          <span className={clsx("mx-auto grid size-20 place-items-center rounded-full border-2 font-display text-3xl", t.line, t.accent)}>{initials}</span>
          <h1 className="mt-4 font-display text-4xl leading-tight">{page.title}</h1>
          {page.bio ? <p className={clsx("mx-auto mt-2 max-w-sm", t.sub)}>{page.bio}</p> : null}
        </header>

        {page.links.length ? (
          <nav className="mt-8 space-y-3" aria-label="Links">
            {page.links.map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className={clsx("flex min-h-14 items-center justify-between gap-3 rounded-2xl px-5 font-semibold transition", t.card)}
              >
                {l.title}
                <ExternalLink className={clsx("size-4 shrink-0", t.sub)} />
              </a>
            ))}
          </nav>
        ) : null}

        {page.menu.length ? (
          <section className="mt-10">
            <h2 className={clsx("font-display text-2xl", t.accent)}>Menu</h2>
            <ul className="mt-3">
              {page.menu.map((m, i) => (
                <li key={i} className={clsx("flex items-baseline justify-between gap-4 border-b py-3 last:border-0", t.line)}>
                  <span className="font-semibold">{m.name}</span>
                  <span className={clsx("shrink-0 tabular-nums", t.sub)}>{m.price}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer className="mt-12 text-center">
          <Link to="/" className={clsx("inline-flex items-center gap-2 text-sm", t.sub)}>
            <AppIcon className="size-5" /> Made with King Codes
          </Link>
        </footer>
      </div>

      {wa ? (
        <a
          href={`https://wa.me/${wa}`}
          target="_blank"
          rel="noopener noreferrer"
          className="fixed inset-x-5 bottom-5 mx-auto flex min-h-14 max-w-md items-center justify-center gap-2 rounded-2xl bg-[#25D366] font-bold text-[#062B17] shadow-lift"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        >
          <MessageCircle className="size-5" /> Chat on WhatsApp
        </a>
      ) : null}
    </main>
  );
}
