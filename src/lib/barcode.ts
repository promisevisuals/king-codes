import JsBarcode from "jsbarcode";

export type BarcodeFormat = "CODE128" | "EAN13" | "EAN8" | "UPC" | "CODE39" | "ITF14";

export const BARCODE_FORMATS: { value: BarcodeFormat; label: string; hint: string }[] = [
  { value: "CODE128", label: "Code 128", hint: "Letters, numbers and symbols. Best for stock and labels." },
  { value: "EAN13", label: "EAN-13", hint: "12 or 13 digits. Retail products sold in shops." },
  { value: "EAN8", label: "EAN-8", hint: "7 or 8 digits. Small retail packs." },
  { value: "UPC", label: "UPC-A", hint: "11 or 12 digits. Products sold in North America." },
  { value: "CODE39", label: "Code 39", hint: "Capital letters, numbers, - . $ / + % and space." },
  { value: "ITF14", label: "ITF-14", hint: "13 or 14 digits. Cartons and shipping boxes." },
];

export const CODE128_LIMIT = 40;
const BASIC_TEXT = /^[\x20-\x7E]*$/;

export function barcodeBlockReason(text: string, format: BarcodeFormat = "CODE128"): string | null {
  const value = text.trim();
  if (!value) return null;
  switch (format) {
    case "EAN13":
      return /^\d{12,13}$/.test(value) ? null : "EAN-13 needs 12 or 13 digits.";
    case "EAN8":
      return /^\d{7,8}$/.test(value) ? null : "EAN-8 needs 7 or 8 digits.";
    case "UPC":
      return /^\d{11,12}$/.test(value) ? null : "UPC-A needs 11 or 12 digits.";
    case "ITF14":
      return /^\d{13,14}$/.test(value) ? null : "ITF-14 needs 13 or 14 digits.";
    case "CODE39":
      return /^[0-9A-Z\-. $/+%]+$/.test(value) ? null : "Code 39 supports capital letters, numbers and - . $ / + % only.";
    default:
      if (!BASIC_TEXT.test(value)) return "Barcodes only support basic English letters, numbers and symbols. Use a QR code for anything else.";
      if (value.length > CODE128_LIMIT)
        return `Too long for a barcode (${value.length} characters). Keep it to ${CODE128_LIMIT} or fewer, or use a QR code.`;
      return null;
  }
}

type Options = { showText: boolean; format?: BarcodeFormat; color?: string; height?: number };

function options(o: Options, valid: (ok: boolean) => void) {
  return {
    format: o.format || "CODE128",
    width: 3,
    height: o.height ?? 120,
    margin: 18,
    displayValue: o.showText,
    font: "Arial",
    fontSize: 20,
    textMargin: 8,
    background: "#ffffff",
    lineColor: o.color || "#000000",
    valid,
  };
}

export function makeBarcodePng(text: string, o: Options): string {
  const blocked = barcodeBlockReason(text, o.format);
  if (blocked) throw new Error(blocked);
  const canvas = document.createElement("canvas");
  let ok = true;
  try {
    JsBarcode(canvas, text.trim(), options(o, (v) => (ok = v)));
  } catch {
    ok = false;
  }
  if (!ok) throw new Error("This value isn't valid for the chosen barcode type. Check the check-digit or switch to Code 128.");
  return canvas.toDataURL("image/png");
}

export function makeBarcodeSvg(text: string, o: Options): { svg: string; width: number; height: number } {
  const blocked = barcodeBlockReason(text, o.format);
  if (blocked) throw new Error(blocked);
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  let ok = true;
  JsBarcode(el, text.trim(), options(o, (v) => (ok = v)));
  if (!ok) throw new Error("This value isn't valid for the chosen barcode type.");
  el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const width = Number.parseFloat(el.getAttribute("width") || "400");
  const height = Number.parseFloat(el.getAttribute("height") || "160");
  return { svg: new XMLSerializer().serializeToString(el), width, height };
}
