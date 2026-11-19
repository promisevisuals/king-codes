import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Camera, CameraOff, Copy, ExternalLink, ImageUp, KeyRound, Landmark, Lock, UserPlus, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Notice, PageHeader, Panel } from "@/components/ui";
import { interpretScan } from "@/lib/qr/content";
import { canUseCamera, scanFile, scanSource, type ScanHit } from "@/lib/scanner";

export const Route = createFileRoute("/app/scan")({ component: ScanPage });

type HistoryItem = { value: string; at: number };
const HISTORY_KEY = "kc-scan-history";

function ScanPage() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<number | null>(null);
  const [live, setLive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [hit, setHit] = useState<ScanHit | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"));
    } catch {
      /* ignore */
    }
    return () => stop();
  }, []);

  function remember(value: string) {
    setHistory((items) => {
      const next = [{ value, at: Date.now() }, ...items.filter((i) => i.value !== value)].slice(0, 12);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function found(result: ScanHit) {
    setHit(result);
    remember(result.value);
    if ("vibrate" in navigator) navigator.vibrate?.(60);
    const meaning = interpretScan(result.value);
    if (meaning.type === "protected-barcode") {
      stop();
      void navigate({ to: "/b/$id", params: { id: meaning.id } });
    }
  }

  function stop() {
    if (loopRef.current) window.clearTimeout(loopRef.current);
    loopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setLive(false);
  }

  async function start() {
    setError("");
    setHit(null);
    if (!canUseCamera()) {
      setError("This browser can't open the camera. Upload a photo of the code instead.");
      return;
    }
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setLive(true);
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        const result = await scanSource(videoRef.current).catch(() => null);
        if (result) {
          stop();
          found(result);
          return;
        }
        loopRef.current = window.setTimeout(() => void tick(), 180);
      };
      void tick();
    } catch (e) {
      stop();
      setError(
        e instanceof Error && /denied|permission|notallowed/i.test(`${e.name} ${e.message}`)
          ? "Camera permission was blocked. Allow camera access for this site in your browser settings, then try again."
          : "Couldn't start the camera. Close other apps using it, or upload a photo instead.",
      );
    } finally {
      setStarting(false);
    }
  }

  async function fromFile(file?: File) {
    if (!file) return;
    setError("");
    setHit(null);
    setFileBusy(true);
    try {
      const result = await scanFile(file);
      if (!result) setError("No code found in that image. Try a sharper photo with the whole code in view.");
      else found(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that image.");
    } finally {
      setFileBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Scan" description="Read any QR code or barcode with your camera or from a photo. Nothing is uploaded." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <div className="relative overflow-hidden rounded-[24px] bg-onyx">
            <video ref={videoRef} muted playsInline className={live ? "block aspect-[4/3] w-full object-cover" : "hidden"} />
            {live ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="relative aspect-square w-[62%] max-w-[320px] rounded-3xl border-2 border-[#F1CF72]/80" style={{ ["--scan-h" as string]: "100%" }}>
                  <div className="kc-scanline absolute inset-x-3 top-0 h-0.5 rounded-full bg-[#F1CF72] shadow-[0_0_12px_#F1CF72]" />
                </div>
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-4 p-6 text-center text-[#FAF8F3]">
                <span className="grid size-16 place-items-center rounded-2xl bg-onyx-2 text-[#F1CF72]">
                  <Camera className="size-8" />
                </span>
                <p className="max-w-xs text-[#CFC8B8]">Point your camera at a QR code or barcode. It reads automatically.</p>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {live ? (
              <Button variant="primary" size="lg" onClick={stop}>
                <CameraOff className="size-5" /> Stop camera
              </Button>
            ) : (
              <Button variant="gold" size="lg" busy={starting} onClick={() => void start()}>
                <Camera className="size-5" /> Start camera
              </Button>
            )}
            <label className="inline-flex min-h-13 cursor-pointer items-center justify-center gap-2 rounded-xl bg-card px-4 font-semibold text-ink shadow-card hover:bg-sunk">
              <ImageUp className="size-5" /> {fileBusy ? "Reading…" : "Upload photo"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={fileBusy}
                onChange={(e) => {
                  void fromFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </div>

        <div className="space-y-5">
          <Panel title="Result">{hit ? <ScanResult value={hit.value} format={hit.format} /> : <p className="text-sm text-mute">Scanned content shows here, with quick actions.</p>}</Panel>
          {history.length ? (
            <Panel
              title="Recent scans"
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setHistory([]);
                    localStorage.removeItem(HISTORY_KEY);
                  }}
                >
                  Clear
                </Button>
              }
            >
              <ul className="divide-y divide-line">
                {history.map((h) => (
                  <li key={h.at}>
                    <button type="button" onClick={() => setHit({ value: h.value, format: "history" })} className="w-full py-2.5 text-left">
                      <span className="block truncate text-sm font-semibold text-ink">{h.value.split(/\r?\n/)[0]}</span>
                      <span className="text-xs text-mute">{new Date(h.at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ScanResult({ value, format }: { value: string; format: string }) {
  const navigate = useNavigate();
  const meaning = interpretScan(value);
  const copy = (text: string, what = "Copied.") => void navigator.clipboard?.writeText(text).then(() => toast.success(what)).catch(() => toast.error("Couldn't copy."));
  return (
    <div className="space-y-4">
      {meaning.type === "url" ? (
        <div className="rounded-2xl bg-sunk p-4">
          <p className="text-sm text-mute">Link to</p>
          <p className="font-semibold text-ink">{meaning.label}</p>
          {/king-codes|\/s\/|\/r\//.test(value) ? null : (
            <p className="mt-2 text-xs text-mute">Check the address before you open it or enter any details.</p>
          )}
        </div>
      ) : null}
      {meaning.type === "wifi" ? (
        <div className="flex items-center gap-3 rounded-2xl bg-sunk p-4">
          <Wifi className="size-6 text-gold-deep" />
          <div className="min-w-0">
            <p className="font-semibold text-ink">{meaning.ssid}</p>
            <p className="text-sm text-mute">Wi-Fi network</p>
          </div>
        </div>
      ) : null}
      {meaning.type === "bank" ? (
        <div className="rounded-2xl bg-sunk p-4">
          <p className="flex items-center gap-2 text-sm text-mute">
            <Landmark className="size-4" /> {meaning.bank}
          </p>
          <p className="font-display text-2xl tracking-wider text-ink">{meaning.accountNumber}</p>
          <p className="text-sm text-ink">{meaning.accountName}</p>
        </div>
      ) : null}
      {meaning.type === "contact" ? (
        <div className="flex items-center gap-3 rounded-2xl bg-sunk p-4">
          <UserPlus className="size-6 text-gold-deep" />
          <p className="font-semibold text-ink">{meaning.name}</p>
        </div>
      ) : null}

      <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line p-3 font-sans text-sm text-ink">{value}</pre>
      <p className="text-xs text-mute">Format: {format.replace(/_/g, " ")}</p>

      <div className="flex flex-wrap gap-2">
        {meaning.type === "url" ? (
          <a href={meaning.url} target="_blank" rel="noopener noreferrer" className="contents">
            <Button variant="primary">
              <ExternalLink className="size-4" /> Open link
            </Button>
          </a>
        ) : null}
        {meaning.type === "wifi" && meaning.password ? (
          <Button variant="primary" onClick={() => copy(meaning.password, "Password copied. Paste it in Wi-Fi settings.")}>
            <KeyRound className="size-4" /> Copy password
          </Button>
        ) : null}
        {meaning.type === "bank" ? (
          <Button variant="primary" onClick={() => copy(meaning.accountNumber, "Account number copied.")}>
            <Copy className="size-4" /> Copy account number
          </Button>
        ) : null}
        {meaning.type === "contact" ? (
          <Button
            variant="primary"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([value], { type: "text/vcard" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = "contact.vcf";
              a.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 2000);
            }}
          >
            <UserPlus className="size-4" /> Save contact
          </Button>
        ) : null}
        {meaning.type === "phone" ? (
          <a href={`tel:${meaning.number}`} className="contents">
            <Button variant="primary">Call {meaning.number}</Button>
          </a>
        ) : null}
        {meaning.type === "email" ? (
          <a href={value} className="contents">
            <Button variant="primary">Email {meaning.address}</Button>
          </a>
        ) : null}
        {meaning.type === "protected-barcode" ? (
          <Button variant="primary" onClick={() => void navigate({ to: "/b/$id", params: { id: meaning.id } })}>
            <Lock className="size-4" /> Unlock with PIN
          </Button>
        ) : null}
        <Button onClick={() => copy(value)}>
          <Copy className="size-4" /> Copy text
        </Button>
      </div>
    </div>
  );
}
