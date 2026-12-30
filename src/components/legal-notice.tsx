/**
 * Copyright & legal notice for King Codes (shared wording across all PromiseVisuals apps).
 * Open it with openLegal(), with <LegalLink />, or by visiting any page with ?legal in the address.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const EVENT = "pv-open-legal";
export const openLegal = () => window.dispatchEvent(new Event(EVENT));
const UPDATED = "23 December 2026";
const CONTACT = "uchepromiseok@gmail.com";

export function LegalLink({ className = "" }: { className?: string }) {
  return (
    <button type="button" className={`pv-legal-link ${className}`} onClick={openLegal}>
      © {new Date().getFullYear()} PromiseVisuals™ · Copyright &amp; legal
    </button>
  );
}

/** Mount once. Listens for openLegal() and for ?legal in the address. */
export function LegalHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(EVENT, on);
    if (new URLSearchParams(window.location.search).has("legal")) setOpen(true);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="pv-legal-scrim" onClick={() => setOpen(false)}>
      <article className="pv-legal" role="dialog" aria-modal="true" aria-labelledby="pv-legal-h" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2 id="pv-legal-h">Copyright &amp; legal notice</h2>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close">
            <X aria-hidden />
          </button>
        </header>
        <p className="pv-legal-lead">© {new Date().getFullYear()} PromiseVisuals Digital Services. All rights reserved.</p>

        <h3>Who owns this app</h3>
        <p>
          King Codes is made and owned by PromiseVisuals Digital Services, a business name registered in Nigeria with the Corporate Affairs Commission (CAC) under the Companies
          and Allied Matters Act 2020, Business Name Registration No. 10025400. PromiseVisuals™ is our trademark. The Nigerian Trademarks Registry has accepted our application and published it in the Trade Marks Journal; the certificate of registration will follow.
          The King Codes name and crown logo are also our marks.
        </p>

        <h3>What is protected</h3>
        <p>
          Everything we created in King Codes is protected by copyright under the Nigerian Copyright Act 2022 and international copyright treaties. That includes the code, the
          design and layout, logos, code styles and templates, the check-in and kiosk system, and all written text.
        </p>

        <h3>Your codes and content stay yours</h3>
        <p>
          The links, text, logos, pictures and business details you put into your codes belong to you (or to whoever gave you permission to use them). You are responsible for
          having the right to use them. We only store and show them so your codes work.
        </p>

        <h3>What you may not do without our written permission</h3>
        <ul>
          <li>Copy, resell or republish King Codes, its code, designs or templates.</li>
          <li>Make look-alike apps or websites, or pretend to be King Codes.</li>
          <li>Use the PromiseVisuals or King Codes name or logo in a way that suggests we made, own or support something we did not.</li>
          <li>Use King Codes for scams, fake payment codes or anything unlawful.</li>
        </ul>

        <h3>Report copying or misuse</h3>
        <p>
          If you see our work copied, our name misused, or a code being used to cheat people, email{" "}
          <a href={`mailto:${CONTACT}?subject=${encodeURIComponent("King Codes: copyright or misuse report")}`}>{CONTACT}</a> with a link or screenshot. We take every report
          seriously and will take action, including legal action where needed.
        </p>

        <p className="pv-legal-small">We may update this notice from time to time. Last updated {UPDATED}.</p>
      </article>
    </div>,
    document.body,
  );
}
