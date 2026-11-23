import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Copy, Landmark } from "lucide-react";
import { useEffect, useState } from "react";
import { AppIcon } from "@/components/brand";
import { formatMoney, readPayParams, type PayDetails } from "@/lib/qr/payment";

/** Public page a King Codes "Pay me" code opens: the account details with big copy buttons. */
export const Route = createFileRoute("/pay")({ component: PayPage });

function PayPage() {
  const [details, setDetails] = useState<PayDetails | null | undefined>(undefined);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    const d = readPayParams(new URLSearchParams(window.location.search));
    setDetails(d);
    if (d) document.title = `Pay ${d.accountName || d.bank}`;
  }, []);

  const copy = (what: string, text: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(what);
        window.setTimeout(() => setCopied((c) => (c === what ? "" : c)), 2500);
      })
      .catch(() => setCopied(""));
  };

  if (details === undefined) return <main className="min-h-dvh bg-onyx" />;

  if (!details) {
    return (
      <main className="grid min-h-dvh place-items-center bg-paper p-6 text-center">
        <div>
          <h1 className="font-display text-3xl text-ink">This pay link is incomplete</h1>
          <p className="mt-2 text-mute">Ask the person for a fresh code or their account details.</p>
        </div>
      </main>
    );
  }

  const spaced = details.accountNumber.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3");
  const money = details.amount ? formatMoney(details.amount) : "";

  return (
    <main className="page-safe min-h-dvh bg-onyx px-5 text-[#FAF8F3]">
      <div className="mx-auto max-w-md pb-12 pt-10">
        <p className="text-center text-sm font-semibold uppercase tracking-[0.2em] text-[#F1CF72]">Pay</p>
        <h1 className="mt-2 text-center font-display text-4xl leading-tight">{details.accountName || "Bank transfer"}</h1>

        <section className="mt-8 rounded-[28px] bg-[#FAF8F3] p-6 text-[#17131F] shadow-lift">
          {money ? (
            <div className="mb-5 border-b border-[#E7E1D4] pb-5 text-center">
              <p className="text-sm text-[#6B6577]">Amount</p>
              <p className="font-display text-4xl">{money}</p>
              {details.note ? <p className="mt-1 text-sm text-[#6B6577]">For: {details.note}</p> : null}
            </div>
          ) : null}
          <p className="flex items-center gap-2 text-sm text-[#6B6577]">
            <Landmark className="size-4" /> {details.bank}
          </p>
          <p className="mt-1 font-display text-4xl tracking-wider tabular-nums">{spaced}</p>
          <p className="text-[#3B3547]">{details.accountName}</p>
          {!money && details.note ? <p className="mt-2 text-sm text-[#6B6577]">For: {details.note}</p> : null}

          <button
            type="button"
            onClick={() => copy("account", details.accountNumber)}
            className="mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#17131F] font-bold text-[#F1CF72]"
          >
            {copied === "account" ? <Check className="size-5" /> : <Copy className="size-5" />}
            {copied === "account" ? "Account number copied" : "Copy account number"}
          </button>
          {money ? (
            <button
              type="button"
              onClick={() => copy("amount", String(Number(details.amount)))}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#E7E1D4] font-semibold"
            >
              {copied === "amount" ? <Check className="size-5" /> : <Copy className="size-5" />}
              {copied === "amount" ? "Amount copied" : "Copy amount"}
            </button>
          ) : null}
        </section>

        <ol className="mt-6 space-y-2 text-sm text-[#CFC8B8]">
          <li>1. Copy the account number.</li>
          <li>2. Open your bank app and choose Transfer.</li>
          <li>3. Paste it, pick {details.bank || "the bank"}, and check the name shown matches before you send.</li>
        </ol>

        <footer className="mt-10 text-center">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-[#CFC8B8]">
            <AppIcon className="size-5" /> Made with King Codes
          </Link>
        </footer>
      </div>
    </main>
  );
}
