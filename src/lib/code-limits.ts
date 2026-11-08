export const BARCODE_LIMIT = 40;

const BASIC_TEXT = /^[\x20-\x7E]*$/;

export function barcodeBlockReason(text: string): string | null {
  if (!BASIC_TEXT.test(text)) {
    return "Barcodes only support basic English letters, numbers, and symbols. Switch to QR code for other characters.";
  }
  if (text.length > BARCODE_LIMIT) {
    return `Too long for a barcode (${text.length} characters). Shorten it to ${BARCODE_LIMIT} or fewer, or switch to QR code.`;
  }
  return null;
}

export function lengthLabel(text: string, mode: "qr" | "barcode"): string {
  if (!text.length) return "";
  if (mode === "qr") return `${text.length} characters`;
  if (!BASIC_TEXT.test(text)) return `${text.length} characters`;
  const left = BARCODE_LIMIT - text.length;
  if (left >= 0) return `${text.length} characters · ${left} left`;
  return `${text.length} characters · ${-left} over`;
}
