import clsx from "clsx";
import { useState } from "react";
import { CrownMark } from "@/components/brand";
import { LegalLink } from "@/components/legal-notice";

/** Runs before first paint: shows the opening splash once per browser session. */
export const PV_SPLASH_SCRIPT = `try{if(sessionStorage.getItem("pv-splash")){document.documentElement.setAttribute("data-pv-seen","1")}else{sessionStorage.setItem("pv-splash","1")}}catch(e){}`;

/** Opening splash: King Codes, a product of PROMISEVISUALS, made in Nigeria. Fades out by itself; tap to skip. */
export function PvSplash() {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <div className="pv-splash" aria-hidden="true" onClick={() => setGone(true)}>
      <div className="pv-splash-glow" />
      <CrownMark className="pv-splash-crown" eye="#0F0C14" />
      <p className="pv-splash-word">King Codes</p>
      <span className="pv-splash-rule" />
      <p className="pv-splash-by">
        <small>a product of</small>
        <strong>PROMISEVISUALS</strong>
      </p>
      <p className="pv-splash-flag">
        <NgFlag /> Made in Nigeria
      </p>
    </div>
  );
}

export function NgFlag({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex h-[0.8em] w-[1.2em] overflow-hidden rounded-[2px] align-[-0.05em] shadow-[0_0_0_1px_rgba(0,0,0,.12)]", className)} aria-label="Nigeria">
      <span className="flex-1 bg-[#008751]" />
      <span className="flex-1 bg-white" />
      <span className="flex-1 bg-[#008751]" />
    </span>
  );
}

/** Small signature for footers and account pages. */
export function PvSignature({ tone = "ink", className }: { tone?: "ink" | "ivory"; className?: string }) {
  return (
    <p className={clsx("pv-signature", tone === "ivory" && "pv-signature-ivory", className)}>
      <span className="pv-sig-by">A product of</span>
      <strong>PROMISEVISUALS</strong>
      <span className="pv-sig-made">
        <NgFlag /> Proudly made in Nigeria
      </span>
      <LegalLink />
    </p>
  );
}
