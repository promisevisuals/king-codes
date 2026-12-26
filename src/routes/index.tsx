import { createFileRoute, Link } from "@tanstack/react-router";
import { isPlayApp } from "@/lib/playstore";
import clsx from "clsx";
import { Check, Minus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CrownMark, Wordmark } from "@/components/brand";
import { PvSignature } from "@/components/pv-brand";
import { SponsorSlot } from "@/components/sponsor-slot";
import { Button } from "@/components/ui";
import { InstallPrompt, isStandalone, ShareAppButton } from "@/components/install-prompt";
import { BUSINESS_FEATURES, PRO_FEATURES } from "@/components/upgrade-dialog";
import { naira, useApp } from "@/lib/app-state";
import { normaliseUrl } from "@/lib/qr/content";
import { DEFAULT_DESIGN, PRESETS, withPreset } from "@/lib/qr/design";
import { renderQrSvg } from "@/lib/qr/render";

export const Route = createFileRoute("/")({ component: Landing });

const DEMO_STYLES = ["royal", "gold", "whatsapp", "sunset"] as const;

function Landing() {
  const { prices, session } = useApp();
  const [text, setText] = useState("kingsbakery.ng/menu");
  const [style, setStyle] = useState<(typeof DEMO_STYLES)[number]>("royal");

  // Old protected links were /?protected=<id>; send them to the new unlock page.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("protected");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) window.location.replace(`/s/${id}`);
    // The home-screen app (including copies installed before the redesign) opens straight into the app.
    else if (isStandalone() || isPlayApp()) window.location.replace("/app");
  }, []);

  const svg = useMemo(() => {
    const preset = PRESETS.find((p) => p.id === style)!;
    const design = withPreset(DEFAULT_DESIGN, preset);
    try {
      return renderQrSvg(normaliseUrl(text) || "https://kingcodes.promisevisuals.com", { ...design, frameText: preset.design.frameText ?? "Scan for menu" }).svg;
    } catch {
      return "";
    }
  }, [text, style]);

  return (
    <div className="bg-paper text-ink">
      <header className="page-safe mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 pb-2 sm:px-8">
        <Link to="/">
          <Wordmark />
        </Link>
        <nav aria-label="Site" className="hidden items-center gap-7 text-[15px] font-semibold text-mute md:flex">
          <a href="#for-you" className="hover:text-ink">
            Who it's for
          </a>
          <a href="#pricing" className="hover:text-ink">
            Pricing
          </a>
          <a href="#questions" className="hover:text-ink">
            Questions
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <ShareAppButton label={false} />
          <Link to="/app">
            <Button variant="primary" size="sm">
              {session ? "Open the app" : "Start free"}
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero: the product is the headline. */}
      <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-16">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs text-mute shadow-card">
            <span className="uppercase tracking-[0.18em]">A product of</span>
            <strong className="bg-gradient-to-r from-[#9A7417] via-[#D4A63A] to-[#9A7417] bg-clip-text font-bold tracking-[0.2em] text-transparent">PROMISEVISUALS</strong>
          </p>
          <h1 className="font-display text-[2.75rem] leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.5rem]">
            QR codes that look like your brand, and prove they work.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-mute">
            Design it, check it scans, print it. Change the link later and see who scanned. Run staff check-in from the same app. Priced in naira.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/app">
              <Button variant="primary" size="lg">
                Make a QR code free
              </Button>
            </Link>
            <a href="#pricing">
              <Button variant="ghost" size="lg">
                See plans from {naira(prices.pro_monthly_ngn)}
              </Button>
            </a>
          </div>
          <p className="mt-4 text-sm text-mute">No account needed to create and download.</p>
        </div>

        <div className="rounded-[32px] bg-onyx p-5 shadow-lift sm:p-7">
          <div className="rounded-[22px] bg-[#FAF8F3] p-6 sm:p-8">
            <div key={style} className="kc-assemble mx-auto w-full max-w-[300px] [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
          <label htmlFor="hero-link" className="mt-5 block text-sm font-semibold text-[#CFC8B8]">
            Try it with your link
          </label>
          <input
            id="hero-link"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            className="mt-2 min-h-12 w-full rounded-xl border border-onyx-2 bg-onyx-2 px-4 text-[#FAF8F3] outline-none placeholder:text-[#A69FB2] focus:border-[#F1CF72]"
          />
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Demo style">
            {DEMO_STYLES.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={style === id}
                onClick={() => setStyle(id)}
                className={clsx(
                  "min-h-9 rounded-full px-4 text-sm font-semibold transition",
                  style === id ? "bg-[#F1CF72] text-onyx" : "bg-onyx-2 text-[#CFC8B8] hover:text-[#FAF8F3]",
                )}
              >
                {PRESETS.find((p) => p.id === id)?.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Use cases: specific to how Nigerian businesses actually use codes */}
      <section id="for-you" className="border-y border-line bg-card">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <h2 className="max-w-2xl font-display text-4xl leading-tight tracking-tight sm:text-5xl">One app for the counter, the shelf and the front door.</h2>
          <div className="mt-12 grid gap-10 md:grid-cols-3">
            <UseCase
              title="Restaurants and shops"
              points={["Menu page with prices and a WhatsApp order button", "Bank-transfer QR so customers copy your account number without typos", "Table codes in bulk, each with your logo"]}
            />
            <UseCase
              title="Stock and retail"
              points={["Code 128, EAN-13 and UPC labels", "Stock in and out with low-stock alerts", "Scan a label with your phone to find the product"]}
            />
            <UseCase
              title="Offices, schools and sites"
              points={["Staff clock in by scanning a code at the door", "The code changes every 30 seconds, so photos don't work from home", "Late arrivals and shared-phone check-ins flagged"]}
            />
          </div>
        </div>
      </section>

      {/* Comparison */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <h2 className="max-w-2xl font-display text-4xl leading-tight tracking-tight sm:text-5xl">What you get that dollar-priced tools leave out.</h2>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-line text-sm text-mute">
                <th className="py-3 pr-4 font-semibold">
                  <span className="sr-only">Feature</span>
                </th>
                <th className="w-40 py-3 font-semibold text-ink">King Codes</th>
                <th className="w-48 py-3 font-semibold">Typical global QR tool</th>
              </tr>
            </thead>
            <tbody className="text-[15px]">
              {(
                [
                  ["Paid plan price", `From ${naira(prices.pro_monthly_ngn)} a month`, "Around $7–$16 a month, often billed yearly in dollars"],
                  ["Free codes keep working", true, "Some switch codes off after a trial"],
                  ["Scan check before you download", true, false],
                  ["Bank-transfer QR for Nigerian accounts", true, false],
                  ["WhatsApp chat and group codes with the logo", true, "Sometimes"],
                  ["Staff check-in with a rotating code", true, false],
                  ["Link page with menu and WhatsApp button", true, "Often a separate product"],
                ] as [string, string | boolean, string | boolean][]
              ).map(([label, ours, theirs]) => (
                <tr key={label} className="border-b border-line last:border-0">
                  <td className="py-4 pr-4 font-semibold">{label}</td>
                  <td className="py-4">{ours === true ? <Check className="size-5 text-ok" aria-label="Included" /> : <span className="font-semibold">{ours}</span>}</td>
                  <td className="py-4 text-mute">{theirs === false ? <Minus className="size-5" aria-label="Not included" /> : theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mx-auto max-w-3xl px-5 pb-16 sm:px-8">
        <SponsorSlot showToPaid />
      </div>

      {/* Pricing */}
      <section id="pricing" className="bg-onyx text-[#FAF8F3]">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <div className="flex items-center gap-3">
            <CrownMark className="size-10" eye="#17131F" />
            <h2 className="font-display text-4xl tracking-tight sm:text-5xl">Plans in naira</h2>
          </div>
          <p className="mt-3 max-w-xl text-[#CFC8B8]">Start free. Upgrade when you want your logo, editable links and scan insights. Pay yearly and get two months free.</p>
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            <Plan name="Free" price={naira(0)} period="forever" features={["Unlimited QR codes and barcodes", "Full designer with frames and colours", "PNG, SVG and PDF downloads", "Scanner with smart actions"]} />
            <Plan name="Pro" price={naira(prices.pro_monthly_ngn)} period={`a month · ${naira(prices.pro_yearly_ngn)} a year`} features={PRO_FEATURES} featured />
            <Plan name="Business" price={naira(prices.business_monthly_ngn)} period={`a month · ${naira(prices.business_yearly_ngn)} a year`} features={BUSINESS_FEATURES} />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="questions" className="mx-auto max-w-3xl px-5 py-20 sm:px-8">
        <h2 className="font-display text-4xl tracking-tight">Questions</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {[
            ["Do I need an account?", "No. Create, style and download as many codes as you like. An account lets you save codes, edit dynamic links and see scans."],
            ["Will my code stop working if I stop paying?", "Normal QR codes hold their content directly, so they work forever. Dynamic codes, link pages and protected codes run through King Codes and need an active plan to keep their extra features."],
            ["Can I change a QR after printing it?", "Yes, with a dynamic QR on Pro. It points to a short link whose destination you can change any time."],
            ["How does staff check-in stop cheating?", "The door code changes every 30 seconds, so a photo taken yesterday doesn't work. Each phone is recorded, so one phone clocking in for several people is flagged."],
            ["How do I pay?", "By bank transfer in naira. Your plan is switched on as soon as the payment is confirmed."],
          ].map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                {q}
                <span className="text-2xl leading-none text-gold-deep transition group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-prose text-mute">{a}</p>
            </details>
          ))}
        </div>
        <div className="mt-12 text-center">
          <Link to="/app">
            <Button variant="primary" size="lg">
              Make your first code
            </Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-mute sm:px-8">
          <Wordmark />
          <nav className="flex flex-wrap gap-x-5 gap-y-1">
            <Link to="/app" className="hover:text-ink">Open the app</Link>
            <Link to="/advertise" className="hover:text-ink">Advertise with us</Link>
          </nav>
          <p>© {new Date().getFullYear()} PromiseVisuals Digital Services</p>
        </div>
        <div className="border-t border-line py-5">
          <PvSignature />
        </div>
      </footer>
      <InstallPrompt />
    </div>
  );
}

function UseCase({ title, points }: { title: string; points: string[] }) {
  return (
    <div>
      <h3 className="font-display text-2xl">{title}</h3>
      <ul className="mt-4 space-y-3 text-mute">
        {points.map((p) => (
          <li key={p} className="flex gap-3">
            <span className="mt-2.5 h-px w-4 shrink-0 bg-gold" aria-hidden="true" />
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Plan({ name, price, period, features, featured }: { name: string; price: string; period: string; features: string[]; featured?: boolean }) {
  return (
    <div className={clsx("flex flex-col rounded-[24px] p-6", featured ? "bg-[#FAF8F3] text-onyx" : "bg-onyx-2")}>
      <p className={clsx("font-semibold", featured ? "text-[#9A7417]" : "text-[#F1CF72]")}>{name}</p>
      <p className="mt-2 font-display text-5xl">{price}</p>
      <p className={clsx("mt-1 text-sm", featured ? "text-[#6B6577]" : "text-[#A69FB2]")}>{period}</p>
      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
        {features.map((f) => (
          <li key={f} className="flex gap-2">
            <Check className={clsx("mt-0.5 size-4 shrink-0", featured ? "text-[#9A7417]" : "text-[#F1CF72]")} /> {f}
          </li>
        ))}
      </ul>
      <Link to="/app" className="mt-6">
        <Button variant={featured ? "primary" : "gold"} block className={featured ? "!bg-[#17131F] !text-[#FAF8F3]" : undefined}>
          {name === "Free" ? "Start free" : `Get ${name}`}
        </Button>
      </Link>
    </div>
  );
}
