/**
 * Decode QR codes and barcodes from images or the camera.
 * 1. The browser's native BarcodeDetector where available (fast, most Android phones).
 * 2. jsQR for QR codes everywhere else.
 * 3. ZXing for product barcodes (EAN, UPC, Code 128, Code 39, ITF…) on iPhone, desktop and phones
 *    whose native detector lacks them. Loaded on demand and bundled, so it works offline.
 */

type Detector = { detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string; format?: string }>> };
type DetectorCtor = {
  new (options?: { formats?: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const WANTED = ["qr_code", "code_128", "ean_13", "ean_8", "upc_a", "upc_e", "code_39", "code_93", "itf", "codabar", "data_matrix", "pdf417"];

let detectorPromise: Promise<Detector | null> | null = null;

function nativeDetector(): Promise<Detector | null> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const Ctor = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      if (!Ctor) return null;
      try {
        const supported = (await Ctor.getSupportedFormats?.()) ?? ["qr_code"];
        const formats = WANTED.filter((f) => supported.includes(f));
        return new Ctor({ formats: formats.length ? formats : ["qr_code"] });
      } catch {
        return null;
      }
    })();
  }
  return detectorPromise;
}

type JsQr = (data: Uint8ClampedArray, width: number, height: number, options?: { inversionAttempts?: string }) => { data: string } | null;
let jsqrPromise: Promise<JsQr> | null = null;
function loadJsQr(): Promise<JsQr> {
  if (!jsqrPromise) jsqrPromise = import("jsqr").then((m) => (m.default ?? m) as unknown as JsQr);
  return jsqrPromise;
}

export type ScanHit = { value: string; format: string };

const work = typeof document !== "undefined" ? document.createElement("canvas") : null;
const band = typeof document !== "undefined" ? document.createElement("canvas") : null;

/* ---------- ZXing (barcodes) ---------- */

type ZxingDecode = (lum: Uint8ClampedArray, width: number, height: number, globalBinarizer: boolean) => ScanHit | null;
let zxingPromise: Promise<ZxingDecode> | null = null;

function loadZxing(): Promise<ZxingDecode> {
  if (!zxingPromise) {
    zxingPromise = import("@zxing/library")
      .then((mod) => {
        // Works whether the bundler hands us the ES module or a CommonJS default export.
        const Z = ((mod as { MultiFormatReader?: unknown }).MultiFormatReader ? mod : (mod as unknown as { default: typeof mod }).default) as typeof mod;
        if (typeof Z?.MultiFormatReader !== "function") throw new Error("Barcode decoder failed to load.");
        const F = Z.BarcodeFormat;
        const hints = new Map<unknown, unknown>();
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR, F.DATA_MATRIX]);
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
        const reader = new Z.MultiFormatReader();
        reader.setHints(hints as never);
        return (lum: Uint8ClampedArray, width: number, height: number, globalBinarizer: boolean) => {
          try {
            const source = new Z.RGBLuminanceSource(lum, width, height);
            const binarizer = globalBinarizer ? new Z.GlobalHistogramBinarizer(source) : new Z.HybridBinarizer(source);
            const result = reader.decodeWithState(new Z.BinaryBitmap(binarizer));
            const text = result?.getText();
            if (!text) return null;
            const name = String(F[result.getBarcodeFormat()] ?? "barcode").toLowerCase();
            return { value: text, format: name === "pdf_417" ? "pdf417" : name };
          } catch {
            return null; // NotFoundException, checksum or format errors: nothing readable in this frame
          } finally {
            reader.reset();
          }
        };
      })
      .catch((e) => {
        zxingPromise = null;
        throw e;
      });
  }
  return zxingPromise;
}

/** Grayscale the centre of the frame (where people aim) and try ZXing, optionally rotated 90°. */
async function decodeBarcode(source: CanvasImageSource, width: number, height: number, attempt: number): Promise<ScanHit | null> {
  if (!band || !width || !height) return null;
  const decode = await loadZxing().catch(() => null);
  if (!decode) return null;
  const rotate = attempt % 4 === 3;
  // Crop: most of the width, the middle 60% of the height. Barcodes need horizontal detail.
  const cw = Math.round(width * 0.9);
  const ch = Math.round(height * 0.6);
  const sx = Math.round((width - cw) / 2);
  const sy = Math.round((height - ch) / 2);
  const scale = Math.min(1, 1280 / cw);
  const w = Math.max(1, Math.round(cw * scale));
  const h = Math.max(1, Math.round(ch * scale));
  band.width = rotate ? h : w;
  band.height = rotate ? w : h;
  const ctx = band.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.save();
  if (rotate) {
    ctx.translate(h, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, sx, sy, cw, ch, 0, 0, w, h);
  ctx.restore();
  const { data } = ctx.getImageData(0, 0, band.width, band.height);
  const lum = new Uint8ClampedArray(band.width * band.height);
  for (let i = 0, j = 0; j < lum.length; i += 4, j += 1) lum[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  return decode(lum, band.width, band.height, attempt % 2 === 1);
}

/** Full-image ZXing pass for photos: no crop, both binarizers, both orientations. */
async function decodeBarcodeWhole(source: CanvasImageSource, width: number, height: number): Promise<ScanHit | null> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const hit = await decodeBarcode(source, width, height, attempt === 2 ? 3 : attempt);
    if (hit) return hit;
  }
  return null;
}

async function decodePixels(source: CanvasImageSource, width: number, height: number): Promise<ScanHit | null> {
  if (!work || !width || !height) return null;
  const scale = Math.min(1, 1000 / Math.max(width, height));
  work.width = Math.round(width * scale);
  work.height = Math.round(height * scale);
  const ctx = work.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, work.width, work.height);
  const pixels = ctx.getImageData(0, 0, work.width, work.height);
  const jsqr = await loadJsQr();
  const hit = jsqr(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" });
  return hit?.data ? { value: hit.data, format: "qr_code" } : null;
}

let frame = 0;

/**
 * One scan attempt. Camera frames alternate between QR (jsQR) and barcode (ZXing) passes so each
 * frame stays fast; photos get every decoder.
 */
export async function scanSource(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<ScanHit | null> {
  const detector = await nativeDetector();
  if (detector) {
    try {
      const hits = await detector.detect(source);
      if (hits[0]?.rawValue) return { value: hits[0].rawValue, format: hits[0].format || "qr_code" };
    } catch {
      /* fall through to the bundled decoders */
    }
  }
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (source instanceof HTMLVideoElement) {
    frame += 1;
    if (frame % 3 === 0) return decodePixels(source, width, height);
    return decodeBarcode(source, width, height, frame);
  }
  return (await decodePixels(source, width, height)) ?? (await decodeBarcodeWhole(source, width, height));
}

/** Start loading the barcode decoder early, e.g. when the camera opens. */
export function warmUpBarcodeDecoder() {
  void loadZxing().catch(() => undefined);
}

export async function scanFile(file: File): Promise<ScanHit | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("This image could not be opened. Choose a JPG or PNG."));
    });
    return await scanSource(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decode an image we just rendered, to confirm a styled design still scans. */
export async function verifyDataUrl(dataUrl: string, expected: string): Promise<"pass" | "fail" | "unknown"> {
  try {
    const image = new Image();
    image.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("load"));
    });
    // Put it on white so transparent designs are judged on a light surface.
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "unknown";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const hit = (await decodePixels(canvas, canvas.width, canvas.height)) ?? (await scanSource(canvas));
    if (!hit) return "fail";
    return hit.value === expected ? "pass" : "fail";
  } catch {
    return "unknown";
  }
}

export function canUseCamera() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}
