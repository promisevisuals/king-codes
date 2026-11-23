import { Download, Share, Share2, SquarePlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppIcon } from "@/components/brand";
import { Button } from "@/components/ui";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const DISMISS_KEY = "kc-install-dismissed";
const DISMISS_DAYS = 7;

/** Captured once at module load so the event isn't lost before React mounts. */
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIos() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Install the app from anywhere (Account page, menus). Returns false when the browser can't prompt. */
export async function promptInstall() {
  if (!deferred) return false;
  await deferred.prompt();
  const choice = await deferred.userChoice.catch(() => null);
  deferred = null;
  listeners.forEach((l) => l());
  return choice?.outcome === "accepted";
}

export function useInstallAvailable() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const update = () => setAvailable(!!deferred);
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return available;
}

/** Bottom card that offers to install King Codes on the home screen. */
export function InstallPrompt({ aboveTabBar = false }: { aboveTabBar?: boolean }) {
  const canPrompt = useInstallAvailable();
  const [show, setShow] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (at && Date.now() - at < DISMISS_DAYS * 86400000) return;
    } catch {
      /* ignore */
    }
    setIos(isIos());
    // Give the page a moment before asking.
    const t = window.setTimeout(() => setShow(true), 2500);
    return () => window.clearTimeout(t);
  }, []);

  function dismiss() {
    setShow(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  if (!show || (!canPrompt && !ios)) return null;

  return (
    <div
      role="dialog"
      aria-label="Install King Codes"
      className={`fixed inset-x-3 z-40 mx-auto max-w-md rounded-[22px] bg-onyx p-4 text-[#FAF8F3] shadow-lift sm:inset-x-auto sm:right-6 ${aboveTabBar ? "bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6" : "bottom-[max(1rem,env(safe-area-inset-bottom))]"}`}
    >
      <div className="flex items-start gap-3">
        <AppIcon className="size-12 shrink-0 ring-1 ring-[#F1CF72]/40" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-tight">Install King Codes</p>
          {ios ? (
            <p className="mt-1 text-sm text-[#CFC8B8]">
              Tap <Share className="inline size-4 -translate-y-0.5 text-[#F1CF72]" aria-label="Share" /> in Safari, then{" "}
              <span className="whitespace-nowrap font-semibold text-[#FAF8F3]">
                <SquarePlus className="inline size-4 -translate-y-0.5 text-[#F1CF72]" /> Add to Home Screen
              </span>
              .
            </p>
          ) : (
            <p className="mt-1 text-sm text-[#CFC8B8]">Add it to your home screen. Opens like an app, scans offline.</p>
          )}
        </div>
        <button type="button" onClick={dismiss} aria-label="Not now" className="-mr-1 -mt-1 rounded-full p-1.5 text-[#A69FB2] hover:bg-onyx-2 hover:text-[#FAF8F3]">
          <X className="size-5" />
        </button>
      </div>
      {!ios ? (
        <Button
          variant="gold"
          block
          className="mt-3"
          onClick={async () => {
            const accepted = await promptInstall();
            if (accepted) toast.success("King Codes is on your home screen.");
            setShow(false);
          }}
        >
          <Download className="size-4" /> Install
        </Button>
      ) : null}
    </div>
  );
}

/** A few warm invitations; one is picked each time so repeat shares don't feel copy-pasted. */
const SHARE_MESSAGES = [
  "👑 Found a gem! King Codes makes beautiful branded QR codes and barcodes for your business, with your logo and colours. Track every scan, run staff check-in, and it's priced in naira. Free to start! ✨",
  "💸 No more spelling out your account number! With King Codes you make a 'Pay me' QR code: customers scan it and copy your details in one tap. It even reads OPay and bank pay codes. Try it free! 👑",
  "📲 One app for every code: make stylish QR codes and barcodes, scan anything (menus, Wi-Fi, products, OPay and bank pay codes), lock content with a PIN and track staff attendance. King Codes, built for Nigerian businesses. 🇳🇬",
  "✨ Make your business look premium in minutes! King Codes turns your links, menus, WhatsApp and bank details into gorgeous QR codes your customers will love to scan. Free to start, no stress. 👑",
];

/** Share the King Codes link with the phone's share sheet, or copy it. */
export async function shareApp() {
  const message = SHARE_MESSAGES[Math.floor(Math.random() * SHARE_MESSAGES.length)];
  const url = window.location.origin;
  const data = { title: "King Codes 👑 QR codes, barcodes & Pay me codes", text: message, url };
  try {
    if (navigator.share) {
      await navigator.share(data);
      return;
    }
    await navigator.clipboard.writeText(`${message}\n\n👉 ${url}`);
    toast.success("Message and link copied. Paste it on WhatsApp to share King Codes.");
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    toast.error("Couldn't open sharing. The link is " + data.url);
  }
}

export function ShareAppButton({ tone = "light", label = true }: { tone?: "light" | "dark"; label?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => void shareApp()}
      aria-label="Share King Codes"
      className={
        tone === "dark"
          ? "inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-semibold text-[#CFC8B8] hover:bg-onyx-2 hover:text-[#FAF8F3]"
          : "inline-flex min-h-9 items-center gap-2 rounded-full bg-card px-3 text-sm font-semibold text-ink shadow-card hover:bg-sunk"
      }
    >
      <Share2 className="size-4" />
      {label ? "Share" : null}
    </button>
  );
}
