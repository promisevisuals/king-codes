import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { ArrowUpRight, Megaphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getLiveAds, trackSponsor, type Sponsor } from "@/lib/api/sponsors";
import { useApp } from "@/lib/app-state";
import { isPlayApp } from "@/lib/playstore";

/**
 * One sponsored card. Paid plans never see it.
 * Shows a live paid sponsor when there is one, otherwise a card inviting businesses to advertise.
 */
export function SponsorSlot({ className, showToPaid = false }: { className?: string; showToPaid?: boolean }) {
  const { isPro, ready } = useApp();
  const [state, setState] = useState<{ sponsor: Sponsor | null; enabled: boolean } | null>(null);
  const seen = useRef(false);

  useEffect(() => {
    let alive = true;
    void getLiveAds().then(({ sponsors, settings }) => {
      if (!alive) return;
      const sponsor = sponsors.length ? sponsors[Math.floor(Math.random() * sponsors.length)] : null;
      setState({ sponsor, enabled: settings.ads_enabled });
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (state?.sponsor && !seen.current) {
      seen.current = true;
      void trackSponsor(state.sponsor.id, false);
    }
  }, [state]);

  if (!ready || !state || !state.enabled || (isPro && !showToPaid)) return null;

  const s = state.sponsor;
  if (!s) {
    // Google Play app: no invitation to buy an advert (booking happens on the website).
    if (isPlayApp()) return null;
    return (
      <Link
        to="/advertise"
        className={clsx("group flex items-center gap-4 rounded-[20px] border border-dashed border-line bg-card p-4 shadow-card transition hover:border-gold", className)}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gold-soft text-gold-deep">
          <Megaphone className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">Advertise your business here</span>
          <span className="block text-sm text-mute">Reach Nigerian business owners who make QR codes every day.</span>
        </span>
        <ArrowUpRight className="size-5 shrink-0 text-mute transition group-hover:text-gold-deep" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <a
      href={s.link_url}
      target="_blank"
      rel="sponsored noopener noreferrer"
      onClick={() => void trackSponsor(s.id, true)}
      className={clsx("group relative flex items-center gap-4 overflow-hidden rounded-[20px] bg-card p-4 shadow-card transition hover:shadow-lift", className)}
    >
      <span className="absolute right-3 top-2.5 rounded-full bg-sunk px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-mute">Sponsored</span>
      {s.image_url ? (
        <img src={s.image_url} alt="" loading="lazy" className="size-16 shrink-0 rounded-2xl object-cover" />
      ) : (
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-onyx font-display text-2xl text-[#F1CF72]">{s.title.slice(0, 1)}</span>
      )}
      <span className="min-w-0 flex-1 pr-14">
        <span className="block font-semibold text-ink">{s.title}</span>
        {s.body ? <span className="mt-0.5 block text-sm text-mute line-clamp-2">{s.body}</span> : null}
        <span className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-gold-deep">
          {s.cta} <ArrowUpRight className="size-4" aria-hidden="true" />
        </span>
      </span>
    </a>
  );
}
