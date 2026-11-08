import JsBarcode from "jsbarcode";
import { toDataURL } from "qrcode";
import { barcodeBlockReason } from "@/lib/code-limits";

const QR_TOO_LONG = "This message is too long for a QR code. Shorten it.";
const BARCODE_FAILED = "Could not make a barcode from this text.";

export async function makeQr(text: string): Promise<string> {
  try {
    return await toDataURL(text, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 512,
      color: { dark: "#000000", light: "#ffffff" },
    });
  } catch {
    throw new Error(QR_TOO_LONG);
  }
}

export function makeBarcode(text: string, showText: boolean): string {
  const blocked = barcodeBlockReason(text);
  if (blocked) throw new Error(blocked);
  const canvas = document.createElement("canvas");
  try {
    JsBarcode(canvas, text, {
      format: "CODE128",
      width: 3,
      height: 120,
      margin: 16,
      displayValue: showText,
      font: "Source Sans 3, sans-serif",
      fontSize: 18,
      textMargin: 8,
      background: "#ffffff",
      lineColor: "#000000",
    });
  } catch {
    throw new Error(BARCODE_FAILED);
  }
  return canvas.toDataURL("image/png");
}
