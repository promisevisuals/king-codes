/**
 * Decode QR codes and barcodes from images or the camera.
 * Uses the browser's native BarcodeDetector where available, and the bundled jsQR decoder otherwise
 * (bundled with the app, so scanning keeps working offline).
 */

type Detector = { detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string; format?: string }>> };
type DetectorCtor = {
  new (options?: { formats?: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const WANTED = ["qr_code", "code_128", "ean_13", "ean_8", "upc_a", "upc_e", "code_39", "itf", "data_matrix"];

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

export async function scanSource(source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<ScanHit | null> {
  const detector = await nativeDetector();
  if (detector) {
    try {
      const hits = await detector.detect(source);
      if (hits[0]?.rawValue) return { value: hits[0].rawValue, format: hits[0].format || "qr_code" };
    } catch {
      /* fall through to jsQR */
    }
  }
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  return decodePixels(source, width, height);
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
