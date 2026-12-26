import { createFileRoute, Link } from "@tanstack/react-router";
import { usePlayApp } from "@/lib/playstore";
import { BarChart3, Check, Copy, Megaphone, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Wordmark } from "@/components/brand";
import { PvSignature } from "@/components/pv-brand";
import { Button, Field, Input, Notice, Panel, Textarea } from "@/components/ui";
import { getAdSettings, submitSponsorRequest } from "@/lib/api/sponsors";
import { naira, useApp } from "@/lib/app-state";

export const Route = createFileRoute("/advertise")({
  head: () => ({
    meta: [
      { title: "Advertise on King Codes · reach Nigerian business owners" },
      { name: "description", content: "Put your business in front of Nigerian shop owners, schools and companies who use King Codes every day. Weekly sponsored placements, priced in naira." },
    ],
  }),
  component: AdvertisePage,
});

function AdvertisePage() {
  const play = usePlayApp();
  if (play) return <PlayNotAvailable />;
  return <AdvertiseForm />;
}

/** Google Play app: booking adverts is done on the website, so the app doesn't show this page. */
function PlayNotAvailable() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-6 text-center">
      <div>
        <p className="font-display text-2xl text-ink">This page isn't part of the app.</p>
        <Link to="/app" className="mt-4 inline-block font-semibold text-gold-deep underline">
          Back to King Codes
        </Link>
      </div>
    </main>
  );
}

function AdvertiseForm() {
  const { session, prices, pricesLive } = useApp();
  const [weekly, setWeekly] = useState(5000);
  const [weeks, setWeeks] = useState(1);
  const [form, setForm] = useState({ business: "", contact: "", link: "", message: "", reference: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void getAdSettings().then((s) => setWeekly(s.sponsor_weekly_ngn)).catch(() => undefined);
  }, []);

  const total = weekly * weeks;
  const canPay = pricesLive && prices.payment_enabled && !!prices.account_number;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.business.trim().length < 2) return setError("Enter your business name.");
    if (form.contact.trim().length < 5) return setError("Enter a phone number or email we can reach you on.");
    if (form.link.trim().length < 4) return setError("Enter the website, Instagram or WhatsApp link to promote.");
    if (form.reference.trim().length < 3) return setError("Enter the transfer reference from your bank receipt.");
    setBusy(true);
    try {
      await submitSponsorRequest({
        user_id: session?.user.id ?? null,
        business_name: form.business.trim(),
        contact: form.contact.trim(),
        link_url: form.link.trim(),
        message: form.message,
        weeks,
        amount: total,
        payment_reference: form.reference.trim(),
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="page-safe mx-auto flex max-w-5xl items-center justify-between px-5 pb-2 sm:px-8">
        <Link to="/"><Wordmark /></Link>
        <Link to="/app"><Button size="sm" variant="secondary">Open the app</Button></Link>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8">
        <p className="inline-flex items-center gap-2 rounded-full bg-gold-soft px-3 py-1 text-sm font-semibold text-gold-deep">
          <Megaphone className="size-4" /> Sponsored placements
        </p>
        <h1 className="mt-4 max-w-3xl font-display text-4xl leading-tight tracking-tight sm:text-5xl">Put your business in front of people who run businesses.</h1>
        <p className="mt-4 max-w-2xl text-lg text-mute">
          Shop owners, schools, churches and companies across Nigeria open King Codes to make QR codes, print price tags and run staff check-in. Your card sits right where they work.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            [Users, "Business decision-makers", "People who buy printing, packaging, software and services."],
            [BarChart3, "See your results", "We send you views and clicks at the end of your run."],
            [ShieldCheck, "Clean and clearly labelled", "One tasteful card marked Sponsored. No pop-ups, no tracking pixels."],
          ].map(([Icon, title, text]) => {
            const I = Icon as typeof Users;
            return (
              <div key={title as string} className="rounded-[20px] bg-card p-5 shadow-card">
                <I className="size-5 text-gold-deep" />
                <p className="mt-3 font-semibold">{title as string}</p>
                <p className="mt-1 text-sm text-mute">{text as string}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          <Panel title="Price" description="Your card shows on the King Codes home page and inside the app for free-plan users.">
            <p className="font-display text-5xl">{naira(weekly)}</p>
            <p className="text-mute">per week</p>
            <Field label="How many weeks?" className="mt-6">
              <div className="flex flex-wrap gap-2">
                {[1, 2, 4, 8, 12].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWeeks(w)}
                    className={`min-h-10 rounded-full px-4 text-sm font-semibold ${weeks === w ? "bg-ink text-paper" : "bg-sunk text-mute hover:text-ink"}`}
                  >
                    {w} {w === 1 ? "week" : "weeks"}
                  </button>
                ))}
              </div>
            </Field>
            <div className="mt-6 flex items-baseline justify-between border-t border-line pt-4">
              <span className="text-mute">Total</span>
              <span className="font-display text-3xl">{naira(total)}</span>
            </div>
            {canPay ? (
              <div className="mt-6 rounded-2xl bg-sunk p-4">
                <p className="text-sm font-semibold">Transfer {naira(total)} to</p>
                <dl className="mt-2 space-y-1 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-mute">Bank</dt><dd className="font-semibold">{prices.bank_name}</dd></div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-mute">Account number</dt>
                    <dd className="flex items-center gap-2 font-mono font-semibold">
                      {prices.account_number}
                      <button type="button" aria-label="Copy account number" onClick={() => void navigator.clipboard?.writeText(prices.account_number ?? "").then(() => toast.success("Copied."))}>
                        <Copy className="size-4 text-mute" />
                      </button>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3"><dt className="text-mute">Account name</dt><dd className="font-semibold">{prices.account_name}</dd></div>
                </dl>
              </div>
            ) : (
              <div className="mt-6">
                <Notice tone="info">Payments are being set up. Send the form and we'll contact you with payment details.</Notice>
              </div>
            )}
          </Panel>

          <Panel title="Book your placement" description="Send the form after your transfer. We check it and put your card live, usually the same day.">
            {sent ? (
              <div className="py-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-ok-soft text-ok"><Check className="size-7" /></span>
                <p className="mt-4 font-display text-2xl">Thank you!</p>
                <p className="mt-2 text-mute">We'll confirm your payment and contact you on {form.contact} to finalise your card.</p>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <Field label="Business name"><Input className="min-h-11" value={form.business} onChange={(e) => setForm({ ...form, business: e.target.value })} maxLength={120} /></Field>
                <Field label="Phone, WhatsApp or email"><Input className="min-h-11" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} maxLength={120} /></Field>
                <Field label="Link to promote" hint="Website, Instagram, or a WhatsApp link like https://wa.me/234…"><Input className="min-h-11" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} maxLength={300} /></Field>
                <Field label="What should the card say?" optional><Textarea rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} maxLength={1000} placeholder="Headline, one line about your offer, and a button label" /></Field>
                <Field label="Transfer reference"><Input className="min-h-11" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} maxLength={120} placeholder="From your bank receipt" /></Field>
                {error ? <Notice tone="danger">{error}</Notice> : null}
                <Button type="submit" variant="gold" block busy={busy}>I have paid {naira(total)}</Button>
                <p className="text-center text-xs text-mute">Only pay into the account shown here. We never ask for your card PIN or OTP.</p>
              </form>
            )}
          </Panel>
        </div>
      </main>
      <footer className="border-t border-line py-6">
        <PvSignature />
      </footer>
    </div>
  );
}
