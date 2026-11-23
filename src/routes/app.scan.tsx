import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Barcode, Camera, CameraOff, CheckCircle2, Copy, ExternalLink, Flashlight, FlashlightOff, Globe2, ImageUp, KeyRound, Landmark, Lock, Minus, Package, Plus, Search, TriangleAlert, UserPlus, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Notice, PageHeader, Panel } from "@/components/ui";
import { interpretScan } from "@/lib/qr/content";
import { formatMoney, type PaymentCode } from "@/lib/qr/payment";
import { canUseCamera, scanFile, scanSource, warmUpBarcodeDecoder, type ScanHit } from "@/lib/scanner";
import { checkDigitValid, formatName, gs1Origin, isBookNumber, isLinearBarcode, isProductNumber, lookupProduct, type ProductInfo } from "@/lib/barcode-info";
import { adjustInventoryStock, findInventoryByBarcode, type KCInventoryProduct } from "@/lib/api/business";
import { useApp } from "@/lib/app-state";

export const Route = createFileRoute("/app/scan")({ component: ScanPage });

type HistoryItem = { value: string; at: number; format?: string };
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

  const [torch, setTorch] = useState<boolean | null>(null);

  function remember(value: string, format: string) {
    setHistory((items) => {
      const next = [{ value, at: Date.now(), format }, ...items.filter((i) => i.value !== value)].slice(0, 12);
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
    remember(result.value, result.format);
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
    setTorch(null);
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
      warmUpBarcodeDecoder();
      // Barcodes have thin bars: ask for a sharp HD feed with continuous focus.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      try {
        const caps = (track.getCapabilities?.() ?? {}) as { focusMode?: string[]; torch?: boolean };
        if (caps.focusMode?.includes("continuous")) await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] });
        setTorch(caps.torch ? false : null);
      } catch {
        /* focus and torch are optional extras */
      }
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
        loopRef.current = window.setTimeout(() => void tick(), 120);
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

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      toast.error("This phone doesn't allow the torch here.");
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
                <div className="relative aspect-[3/2] w-[82%] max-w-[440px] rounded-3xl border-2 border-[#F1CF72]/80" style={{ ["--scan-h" as string]: "100%" }}>
                  <div className="kc-scanline absolute inset-x-3 top-0 h-0.5 rounded-full bg-[#F1CF72] shadow-[0_0_12px_#F1CF72]" />
                </div>
                <p className="absolute bottom-3 inset-x-0 text-center text-xs font-semibold text-[#FAF8F3] drop-shadow">
                  QR or barcode: fill the box and hold steady
                </p>
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-4 p-6 text-center text-[#FAF8F3]">
                <span className="grid size-16 place-items-center rounded-2xl bg-onyx-2 text-[#F1CF72]">
                  <Camera className="size-8" />
                </span>
                <p className="max-w-xs text-[#CFC8B8]">Point your camera at a QR code or barcode. It reads automatically.</p>
              </div>
            )}
            {live && torch !== null ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-label={torch ? "Turn torch off" : "Turn torch on"}
                className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-black/50 text-[#FAF8F3] backdrop-blur"
              >
                {torch ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
              </button>
            ) : null}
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
                    <button type="button" onClick={() => setHit({ value: h.value, format: h.format ?? "history" })} className="w-full py-2.5 text-left">
                      <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
                        {h.format && isLinearBarcode(h.format) ? <Barcode className="size-4 shrink-0 text-mute" /> : null}
                        {historyLabel(h.value)}
                      </span>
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

function historyLabel(value: string) {
  const meaning = interpretScan(value);
  if (meaning.type === "payment") {
    const c = meaning.code;
    return `${c.provider || "Bank"} payment code${c.accountNumber ? ` · ${c.accountNumber}` : ""}${c.amount ? ` · ${formatMoney(c.amount, c.currency)}` : ""}`;
  }
  if (meaning.type === "bank") return `Pay ${meaning.accountName || meaning.bank} · ${meaning.accountNumber}`;
  return value.split(/\r?\n/)[0];
}

function ScanResult({ value, format }: { value: string; format: string }) {
  const navigate = useNavigate();
  const meaning = interpretScan(value);
  const copy = (text: string, what = "Copied.") => void navigator.clipboard?.writeText(text).then(() => toast.success(what)).catch(() => toast.error("Couldn't copy."));
  const barcode = meaning.type === "text" && (isLinearBarcode(format) || (format === "history" && isProductNumber(value.trim())));
  return (
    <div className="space-y-4">
      {barcode ? <BarcodeDetails value={value.trim()} format={format} /> : null}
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
          {meaning.amount ? <p className="mt-2 font-display text-xl text-ink">{formatMoney(meaning.amount)}</p> : null}
          {meaning.note ? <p className="text-sm text-mute">For: {meaning.note}</p> : null}
        </div>
      ) : null}
      {meaning.type === "payment" ? <PaymentCard code={meaning.code} /> : null}
      {meaning.type === "contact" ? (
        <div className="flex items-center gap-3 rounded-2xl bg-sunk p-4">
          <UserPlus className="size-6 text-gold-deep" />
          <p className="font-semibold text-ink">{meaning.name}</p>
        </div>
      ) : null}

      {barcode || meaning.type === "payment" ? null : (
        <>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line p-3 font-sans text-sm text-ink">{value}</pre>
          <p className="text-xs text-mute">Format: {format === "history" ? "from your recent scans" : formatName(format)}</p>
        </>
      )}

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
          <Button variant="primary" onClick={() => copy(meaning.accountNumber, "Account number copied. Paste it in your bank app.")}>
            <Copy className="size-4" /> Copy account number
          </Button>
        ) : null}
        {meaning.type === "bank" && meaning.amount ? (
          <Button onClick={() => copy(meaning.amount ?? "", "Amount copied.")}>
            <Copy className="size-4" /> Copy amount
          </Button>
        ) : null}
        {meaning.type === "payment" && meaning.code.accountNumber ? (
          <Button variant="primary" onClick={() => copy(meaning.code.accountNumber, "Account number copied. Paste it in your bank app.")}>
            <Copy className="size-4" /> Copy account number
          </Button>
        ) : null}
        {meaning.type === "payment" && meaning.code.amount ? (
          <Button onClick={() => copy(Number(meaning.code.amount).toFixed(2), "Amount copied.")}>
            <Copy className="size-4" /> Copy amount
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
        {barcode ? (
          <a href={`https://www.google.com/search?q=${encodeURIComponent(value.trim())}`} target="_blank" rel="noopener noreferrer" className="contents">
            <Button variant="primary">
              <Search className="size-4" /> Search the web
            </Button>
          </a>
        ) : null}
        <Button onClick={() => copy(value)}>
          <Copy className="size-4" /> {barcode ? "Copy number" : meaning.type === "payment" ? "Copy code" : "Copy text"}
        </Button>
      </div>
    </div>
  );
}

/** A bank "Pay me" code from OPay, a bank or another app (NIBSS NQR / EMV QR). Read only. */
function PaymentCard({ code }: { code: PaymentCode }) {
  const issuer = code.provider || code.merchantName || "a bank app";
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-sunk p-4">
        <p className="flex items-center gap-2 text-sm text-mute">
          <Landmark className="size-4" /> {code.scheme === "NQR" ? "Nigerian bank payment code (NQR)" : "Payment code"}
        </p>
        <p className="mt-1 text-sm text-mute">Pay to {issuer} account</p>
        {code.accountNumber ? (
          <p className="font-display text-3xl tracking-wider text-ink">{code.accountNumber.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")}</p>
        ) : code.paymentId ? (
          <p className="break-all font-mono text-lg text-ink">ID {code.paymentId}</p>
        ) : null}
        {code.merchantName ? <p className="text-sm text-mute">Code issued by {code.merchantName}</p> : null}
        <p className="mt-3 font-display text-2xl text-ink">
          {code.amount ? formatMoney(code.amount, code.currency) : <span className="text-base text-mute">No amount set: the payer types it</span>}
        </p>
        {code.reference ? <p className="text-sm text-mute">Reference: {code.reference}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          {code.checksumOk ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-ok"><CheckCircle2 className="size-3.5" /> Code read correctly</span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-warn"><TriangleAlert className="size-3.5" /> Code may be damaged, rescan</span>
          )}
        </div>
      </div>
      <p className="text-sm text-mute">
        To pay: open {code.provider === "OPay" ? "OPay or your bank app" : "your bank app"} and use <strong className="text-ink">Scan to pay</strong> on this code, or send a transfer to the account above. Your bank app shows the
        person's name before you confirm. Check it matches. King Codes only reads the code; it never moves money.
      </p>
    </div>
  );
}

/** Everything we can tell about a barcode: number, type, validity, origin, your stock, product details. */
function BarcodeDetails({ value, format }: { value: string; format: string }) {
  const { session, isPro } = useApp();
  const [product, setProduct] = useState<ProductInfo | null | undefined>(undefined);
  const [stock, setStock] = useState<KCInventoryProduct[] | null>(null);
  const [busy, setBusy] = useState("");
  const valid = checkDigitValid(value);
  const origin = gs1Origin(value);
  const retail = isProductNumber(value);

  useEffect(() => {
    let alive = true;
    setProduct(undefined);
    setStock(null);
    if (retail) void lookupProduct(value).then((p) => alive && setProduct(p));
    else setProduct(null);
    if (session && isPro) void findInventoryByBarcode(value).then((rows) => alive && setStock(rows ?? [])).catch(() => alive && setStock([]));
    return () => {
      alive = false;
    };
  }, [value, retail, session, isPro]);

  async function adjust(item: KCInventoryProduct, delta: number) {
    setBusy(item.id + delta);
    try {
      const updated = await adjustInventoryStock(item.id, delta, delta > 0 ? "Scanned in" : "Scanned out");
      const next = Array.isArray(updated) ? updated[0] : updated;
      setStock((rows) => rows?.map((r) => (r.id === item.id ? { ...r, quantity: next?.quantity ?? r.quantity + delta } : r)) ?? rows);
      toast.success(delta > 0 ? "Added 1 to stock." : "Removed 1 from stock.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update stock.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-sunk p-4">
        <p className="flex items-center gap-2 text-sm text-mute">
          <Barcode className="size-4" /> {format === "history" ? "Barcode" : formatName(format)}
        </p>
        <p className="mt-1 break-all font-mono text-2xl font-semibold tracking-wider text-ink">{value}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          {valid === true ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-ok"><CheckCircle2 className="size-3.5" /> Check digit valid</span>
          ) : valid === false ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-warn"><TriangleAlert className="size-3.5" /> Check digit wrong, rescan</span>
          ) : null}
          {origin ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-ink"><Globe2 className="size-3.5 text-gold-deep" /> {/[()]|Coupon|receipt|GS1/.test(origin) ? origin : `Registered in ${origin}`}</span>
          ) : null}
        </div>
      </div>

      {session && isPro && stock && stock.length ? (
        <div className="rounded-2xl border border-gold/50 bg-gold-soft/40 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-gold-deep"><Package className="size-4" /> In your inventory</p>
          {stock.map((item) => (
            <div key={item.id} className="mt-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{item.name}</p>
                <p className="text-sm text-mute">
                  {item.quantity} {item.unit} in stock{item.quantity <= item.low_stock_threshold ? " · running low" : ""}{item.sku ? ` · SKU ${item.sku}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" aria-label="Remove one" busy={busy === item.id + -1} onClick={() => void adjust(item, -1)}><Minus className="size-4" /></Button>
                <Button size="sm" variant="gold" aria-label="Add one" busy={busy === item.id + 1} onClick={() => void adjust(item, 1)}><Plus className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {retail ? (
        product === undefined ? (
          <div className="flex items-center gap-3 rounded-2xl border border-line p-4 text-sm text-mute">
            <span className="size-4 animate-spin rounded-full border-2 border-line border-t-gold" /> Looking up this product…
          </div>
        ) : product ? (
          <a href={product.url} target="_blank" rel="noopener noreferrer" className="flex gap-4 rounded-2xl border border-line p-4 hover:border-gold">
            {product.image ? (
              <img src={product.image} alt="" loading="lazy" className="size-20 shrink-0 rounded-xl bg-white object-contain" />
            ) : (
              <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-sunk text-mute"><Package className="size-8" /></span>
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink">{product.name}</p>
              {product.brand ? <p className="text-sm text-mute">{isBookNumber(value) ? "by " : ""}{product.brand}</p> : null}
              <ul className="mt-1.5 space-y-0.5 text-xs text-mute">
                {product.details.map((d) => <li key={d}>{d}</li>)}
              </ul>
              <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-gold-deep">From {product.source} <ExternalLink className="size-3" /></p>
            </div>
          </a>
        ) : (
          <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-mute">
            No public product details for this number yet. Many local Nigerian products aren't in the open databases. Search the web, or add it to your inventory.
          </p>
        )
      ) : (
        <p className="text-sm text-mute">This is a {formatName(format)} label, usually a stock number, serial or tracking code set by the business that printed it.</p>
      )}

      {session && isPro && stock && !stock.length ? (
        <Link to="/app/business" search={{ tab: "inventory" }} className="block text-sm font-semibold text-gold-deep hover:underline">
          + Add this barcode to your inventory
        </Link>
      ) : null}
    </div>
  );
}
