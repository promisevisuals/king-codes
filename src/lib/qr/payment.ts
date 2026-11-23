/**
 * Payment QR codes.
 *
 * 1. Reading bank payment codes made by other apps. Nigerian "Pay me" codes from OPay, banks and
 *    other fintechs follow NIBSS NQR, which is built on the worldwide EMV® QR format: a string of
 *    tag-length-value fields that starts with "000201" and ends with a CRC checksum.
 *    We only READ these codes. King Codes never creates them and never moves money.
 *
 * 2. King Codes' own "Pay me" link: a normal web link that opens a small page with the account
 *    details and copy buttons, so it works with any phone camera and any bank app.
 */

export const PAY_HOME = "https://kingcodes.promisevisuals.com";

/* ---------- EMV / NQR reading ---------- */

export type EmvField = { tag: string; value: string };

/** Split an EMV string into fields. Returns null if the lengths don't add up. */
export function parseEmv(raw: string): EmvField[] | null {
  const out: EmvField[] = [];
  let i = 0;
  while (i < raw.length) {
    const tag = raw.slice(i, i + 2);
    const len = Number(raw.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(raw.slice(i + 2, i + 4)) || Number.isNaN(len)) return null;
    const value = raw.slice(i + 4, i + 4 + len);
    if (value.length !== len) return null;
    out.push({ tag, value });
    i += 4 + len;
  }
  return out;
}

/** CRC-16/CCITT-FALSE, as the EMV QR standard uses for tag 63. */
export function emvCrc(text: string) {
  let crc = 0xffff;
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) {
    crc ^= b << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const CURRENCIES: Record<string, string> = { "566": "NGN", "840": "USD", "936": "GHS", "404": "KES", "710": "ZAR", "978": "EUR", "826": "GBP" };

/** Friendly names for providers that appear in the "merchant name" field of personal NQR codes. */
const PROVIDERS: [RegExp, string][] = [
  [/opay/i, "OPay"],
  [/palm\s*pay/i, "PalmPay"],
  [/moniepoint/i, "Moniepoint"],
  [/kuda/i, "Kuda"],
  [/paga/i, "Paga"],
  [/carbon/i, "Carbon"],
  [/fairmoney/i, "FairMoney"],
  [/access/i, "Access Bank"],
  [/zenith/i, "Zenith Bank"],
  [/guaranty|gtbank|gtco/i, "GTBank"],
  [/first\s*bank/i, "First Bank"],
  [/\buba\b|united bank for africa/i, "UBA"],
  [/wema|alat/i, "Wema Bank"],
  [/sterling/i, "Sterling Bank"],
  [/fidelity/i, "Fidelity Bank"],
  [/providus/i, "Providus Bank"],
];

export type PaymentCode = {
  /** "NQR" when the code is registered with NIBSS (Nigeria), otherwise a general EMV payment code. */
  scheme: "NQR" | "EMV";
  /** Name in the code. For personal OPay codes this is the provider, not the person. */
  merchantName: string;
  /** Short provider name when we recognise it, e.g. "OPay". */
  provider: string;
  /** 10-digit Nigerian account number, when the code carries one. */
  accountNumber: string;
  /** The raw payment ID in the code when it isn't a plain account number. */
  paymentId: string;
  amount: string;
  currency: string;
  city: string;
  country: string;
  reference: string;
  /** "fixed" when the person asking for money set the amount inside the code. */
  amountFixed: boolean;
  /** True when the checksum at the end matches, so the code was read without damage. */
  checksumOk: boolean;
};

export function looksLikeEmvPayment(raw: string) {
  return /^000201/.test(raw.trim());
}

export function readPaymentCode(raw: string): PaymentCode | null {
  const value = raw.trim();
  if (!looksLikeEmvPayment(value)) return null;
  const fields = parseEmv(value);
  if (!fields) return null;
  const get = (tag: string) => fields.find((f) => f.tag === tag)?.value ?? "";

  const crcField = fields[fields.length - 1];
  const checksumOk = !!crcField && crcField.tag === "63" && emvCrc(value.slice(0, -4)) === crcField.value.toUpperCase();

  let scheme: PaymentCode["scheme"] = "EMV";
  let accountNumber = "";
  let paymentId = "";
  for (const f of fields) {
    const n = Number(f.tag);
    if (n < 26 || n > 51) continue; // merchant account templates
    const sub = parseEmv(f.value);
    if (!sub) continue;
    const guid = sub.find((s) => s.tag === "00")?.value ?? "";
    const id = sub.find((s) => s.tag === "01")?.value ?? "";
    if (/NIBSS/i.test(guid)) scheme = "NQR";
    const digits = /^[A-Z]?(\d{10})$/i.exec(id)?.[1];
    if (digits && !accountNumber) accountNumber = digits;
    else if (id && !paymentId) paymentId = id;
  }

  const additional = parseEmv(get("62")) ?? [];
  const reference = additional.find((s) => s.tag === "05")?.value || additional.find((s) => s.tag === "01")?.value || "";
  const merchantName = get("59");
  const provider = PROVIDERS.find(([re]) => re.test(merchantName))?.[1] ?? "";
  const amount = get("54");

  return {
    scheme,
    merchantName,
    provider,
    accountNumber,
    paymentId,
    amount,
    amountFixed: !!amount,
    currency: CURRENCIES[get("53")] ?? get("53"),
    city: get("60"),
    country: get("58"),
    reference,
    checksumOk,
  };
}

export function formatMoney(amount: string, currency = "NGN") {
  const n = Number(amount);
  if (!Number.isFinite(n) || !amount) return "";
  const symbol = currency === "NGN" ? "₦" : `${currency} `;
  return `${symbol}${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* ---------- King Codes "Pay me" links ---------- */

export type PayDetails = { accountName: string; bank: string; accountNumber: string; amount?: string; note?: string };

export function buildPayLink(d: PayDetails, home = PAY_HOME) {
  const p = new URLSearchParams();
  p.set("n", d.accountName.trim());
  p.set("b", d.bank.trim());
  p.set("a", d.accountNumber.replace(/\D/g, ""));
  const amount = Number(d.amount);
  if (amount > 0) p.set("amt", String(amount));
  if (d.note?.trim()) p.set("note", d.note.trim());
  return `${home}/pay?${p.toString()}`;
}

/** Read a King Codes pay link back (from a scan or the /pay page). */
export function readPayParams(search: URLSearchParams): PayDetails | null {
  const accountNumber = (search.get("a") || "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(accountNumber)) return null;
  return {
    accountName: (search.get("n") || "").slice(0, 80),
    bank: (search.get("b") || "").slice(0, 60),
    accountNumber,
    amount: Number(search.get("amt")) > 0 ? String(Number(search.get("amt"))) : "",
    note: (search.get("note") || "").slice(0, 120),
  };
}

export function readPayLink(raw: string): PayDetails | null {
  try {
    const url = new URL(raw.trim());
    if (url.pathname.replace(/\/$/, "") !== "/pay") return null;
    if (!/(^|\.)promisevisuals\.com$|king-codes\.vercel\.app$|localhost$|127\.0\.0\.1$/.test(url.hostname)) return null;
    return readPayParams(url.searchParams);
  } catch {
    return null;
  }
}
