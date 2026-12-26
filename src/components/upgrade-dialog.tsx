import { Check } from "lucide-react";
import { isPlayApp } from "@/lib/playstore";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button, Dialog, Segmented } from "@/components/ui";
import { naira, useApp } from "@/lib/app-state";

export const PRO_FEATURES = [
  "Your logo in the centre of every QR",
  "Dynamic QR: change the link after printing",
  "Scan analytics by day, device and city",
  "PIN-protected QR codes and barcodes",
  "Link pages with menu and WhatsApp button",
  "Bulk: 200 designed codes at once, ZIP download",
  "Inventory barcodes with stock tracking",
];
export const BUSINESS_FEATURES = [
  "Everything in Pro",
  "QR staff check-in with a rotating door code",
  "Late arrivals and shared-phone flags",
  "Monthly attendance reports and CSV export",
  "Up to 50 active staff per business",
];

export function UpgradeDialog() {
  const { upgradeFeature, closeUpgrade, prices, session } = useApp();
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  if (!upgradeFeature) return null;
  if (isPlayApp()) return <PlayFeatureNote business={upgradeFeature.needs === "business"} feature={upgradeFeature.feature} onClose={closeUpgrade} />;
  const business = upgradeFeature.needs === "business";
  const price = business
    ? period === "monthly"
      ? prices.business_monthly_ngn
      : prices.business_yearly_ngn
    : period === "monthly"
      ? prices.pro_monthly_ngn
      : prices.pro_yearly_ngn;
  const monthlyEquivalent = period === "yearly" ? Math.round(price / 12) : price;

  return (
    <Dialog open onClose={closeUpgrade} title={business ? "A Business feature" : "A Pro feature"}>
      <p className="text-mute">
        <span className="font-semibold text-ink">{upgradeFeature.feature}</span> is part of King Codes {business ? "Business" : "Pro"}.
      </p>
      <div className="mt-4">
        <Segmented
          label="Billing period"
          size="sm"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "yearly", label: "Yearly · 2 months free" },
          ]}
        />
      </div>
      <div className="mt-4 rounded-2xl bg-onyx p-5 text-[#FAF8F3]">
        <p className="font-display text-4xl text-[#F1CF72]">{naira(price)}</p>
        <p className="mt-1 text-sm text-[#CFC8B8]">
          {period === "monthly" ? "per month" : `per year · about ${naira(monthlyEquivalent)} a month`}
        </p>
        <ul className="mt-4 space-y-2 text-sm">
          {(business ? BUSINESS_FEATURES : PRO_FEATURES).map((f) => (
            <li key={f} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-[#F1CF72]" /> {f}
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-mute">
        {prices.payment_enabled
          ? "Pay by bank transfer from your Account page. Your plan switches on as soon as the payment is confirmed."
          : "Online payment is opening soon. Message us from Account → Help and we'll switch your plan on."}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Link to="/app/account" search={{ tab: "plan" }} onClick={closeUpgrade} className="contents">
          <Button variant="gold" block>
            {session ? "See plans" : "Sign in to upgrade"}
          </Button>
        </Link>
        <Button variant="ghost" block onClick={closeUpgrade}>
          Not now
        </Button>
      </div>
    </Dialog>
  );
}

/** In the Google Play app: what the feature is, with no price or payment steps (Google Play rules). */
function PlayFeatureNote({ business, feature, onClose }: { business: boolean; feature: string; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title={business ? "A Business feature" : "A Pro feature"}>
      <p className="text-mute">
        <span className="font-semibold text-ink">{feature}</span> is part of King Codes {business ? "Business" : "Pro"}.
      </p>
      <ul className="mt-4 space-y-2 rounded-2xl bg-onyx p-5 text-sm text-[#FAF8F3]">
        {(business ? BUSINESS_FEATURES : PRO_FEATURES).map((f) => (
          <li key={f} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-[#F1CF72]" /> {f}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-mute">If your account already has this plan, sign in and it switches on by itself.</p>
      <div className="mt-4">
        <Button variant="ghost" block onClick={onClose}>
          OK
        </Button>
      </div>
    </Dialog>
  );
}
