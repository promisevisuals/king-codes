import { buildPayLink, readPayLink, readPaymentCode, type PaymentCode } from "@/lib/qr/payment";

/**
 * QR content types. Each kind turns form values into the exact text a phone camera understands.
 */

export type ContentKind =
  | "url"
  | "text"
  | "whatsapp"
  | "wifi"
  | "vcard"
  | "bank"
  | "event"
  | "phone"
  | "sms"
  | "email"
  | "location"
  | "page"
  | "sequence";

export type FieldType = "text" | "textarea" | "url" | "tel" | "email" | "select" | "datetime-local" | "toggle" | "number";

export type Field = {
  key: string;
  label: string;
  type: FieldType;
  placeholder?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  half?: boolean;
};

export type KindDef = {
  kind: ContentKind;
  name: string;
  blurb: string;
  fields: Field[];
  build: (v: Record<string, string>) => string;
  validate?: (v: Record<string, string>) => string | null;
  pro?: boolean;
};

/* ---------- escaping helpers (these fix the old vCard bug: real line breaks, no stripped letters) ---------- */

const vEscape = (value: string) =>
  value.trim().replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");

const wifiEscape = (value: string) => value.replace(/([\\;,:"])/g, "\\$1");

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normaliseUrl(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return `https://${value}`;
}

export function isHttpUrl(raw: string) {
  try {
    const url = new URL(normaliseUrl(raw));
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Nigerian numbers: 080… → 23480…; keeps other international numbers as digits. */
export function intlDigits(raw: string) {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits.slice(1);
  if (digits.startsWith("0") && digits.length === 11) digits = `234${digits.slice(1)}`;
  return digits;
}

function icsDate(local: string) {
  // "2026-12-01T18:30" → "20261201T183000"
  return local.replace(/[-:]/g, "").replace(/(T\d{4})$/, "$100").slice(0, 15);
}

export const KINDS: KindDef[] = [
  {
    kind: "url",
    name: "Website",
    blurb: "Open a link",
    fields: [{ key: "url", label: "Website address", type: "url", placeholder: "kingsbakery.ng/menu", required: true }],
    build: (v) => normaliseUrl(v.url),
    validate: (v) => (isHttpUrl(v.url) ? null : "Enter a website address, like kingsbakery.ng"),
  },
  {
    kind: "text",
    name: "Text",
    blurb: "Any message",
    fields: [{ key: "text", label: "Message", type: "textarea", placeholder: "Type or paste your message", required: true }],
    build: (v) => v.text,
    validate: (v) => (v.text?.trim() ? null : "Type a message first."),
  },
  {
    kind: "whatsapp",
    name: "WhatsApp",
    blurb: "Chat or group invite",
    fields: [
      {
        key: "mode",
        label: "Type",
        type: "select",
        options: [
          { value: "chat", label: "Start a chat with my number" },
          { value: "group", label: "Join my group (invite link)" },
        ],
      },
      { key: "number", label: "WhatsApp number", type: "tel", placeholder: "0803 000 0000", hint: "Nigerian numbers are converted to +234 automatically." },
      { key: "message", label: "Pre-filled message (optional)", type: "textarea", placeholder: "Hello, I saw your QR code…" },
      { key: "group", label: "Group invite link", type: "url", placeholder: "https://chat.whatsapp.com/…" },
    ],
    build: (v) => {
      if (v.mode === "group") return v.group.trim();
      const text = v.message?.trim() ? `?text=${encodeURIComponent(v.message.trim())}` : "";
      return `https://wa.me/${intlDigits(v.number || "")}${text}`;
    },
    validate: (v) => {
      if (v.mode === "group") {
        try {
          const url = new URL(v.group.trim());
          return url.hostname === "chat.whatsapp.com" && url.protocol === "https:" ? null : "Paste a https://chat.whatsapp.com/… invite link.";
        } catch {
          return "Paste a https://chat.whatsapp.com/… invite link.";
        }
      }
      return intlDigits(v.number || "").length >= 10 ? null : "Enter a WhatsApp number.";
    },
  },
  {
    kind: "wifi",
    name: "Wi-Fi",
    blurb: "Join without typing",
    fields: [
      { key: "ssid", label: "Network name", type: "text", placeholder: "Kings Lounge", required: true },
      { key: "password", label: "Password", type: "text", placeholder: "Wi-Fi password" },
      {
        key: "security",
        label: "Security",
        type: "select",
        options: [
          { value: "WPA", label: "WPA / WPA2 / WPA3" },
          { value: "WEP", label: "WEP (old routers)" },
          { value: "nopass", label: "No password" },
        ],
        half: true,
      },
      { key: "hidden", label: "Hidden network", type: "toggle", half: true },
    ],
    build: (v) => {
      const sec = v.security || "WPA";
      const pass = sec === "nopass" ? "" : `P:${wifiEscape(v.password || "")};`;
      return `WIFI:T:${sec};S:${wifiEscape(v.ssid.trim())};${pass}${v.hidden === "true" ? "H:true;" : ""};`;
    },
    validate: (v) => {
      if (!v.ssid?.trim()) return "Enter the network name.";
      if ((v.security || "WPA") !== "nopass" && !v.password) return "Enter the Wi-Fi password, or choose No password.";
      return null;
    },
  },
  {
    kind: "vcard",
    name: "Contact card",
    blurb: "Save to phonebook",
    fields: [
      { key: "first", label: "First name", type: "text", required: true, half: true },
      { key: "last", label: "Last name", type: "text", half: true },
      { key: "org", label: "Company", type: "text", half: true },
      { key: "title", label: "Job title", type: "text", half: true },
      { key: "phone", label: "Phone", type: "tel", half: true },
      { key: "email", label: "Email", type: "email", half: true },
      { key: "website", label: "Website", type: "url" },
      { key: "address", label: "Address", type: "text" },
    ],
    build: (v) => {
      const first = v.first?.trim() || "";
      const last = v.last?.trim() || "";
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${vEscape(last)};${vEscape(first)};;;`,
        `FN:${vEscape(`${first} ${last}`.trim())}`,
        v.org?.trim() && `ORG:${vEscape(v.org)}`,
        v.title?.trim() && `TITLE:${vEscape(v.title)}`,
        v.phone?.trim() && `TEL;TYPE=CELL:${v.phone.replace(/[^\d+]/g, "")}`,
        v.email?.trim() && `EMAIL:${v.email.trim()}`,
        v.website?.trim() && `URL:${normaliseUrl(v.website)}`,
        v.address?.trim() && `ADR;TYPE=WORK:;;${vEscape(v.address)};;;;`,
        "END:VCARD",
      ].filter(Boolean);
      return lines.join("\r\n");
    },
    validate: (v) => {
      if (!v.first?.trim()) return "Enter a first name.";
      if (v.email?.trim() && !EMAIL_RE.test(v.email.trim())) return "Enter a valid email address.";
      if (v.website?.trim() && !isHttpUrl(v.website)) return "Enter a valid website.";
      return null;
    },
  },
  {
    kind: "bank",
    name: "Pay me",
    blurb: "Bank details anyone can copy",
    fields: [
      { key: "accountName", label: "Account name", type: "text", required: true },
      { key: "bank", label: "Bank", type: "text", placeholder: "GTBank, Opay, Moniepoint…", required: true, half: true },
      { key: "accountNumber", label: "Account number", type: "tel", placeholder: "10 digits", required: true, half: true },
      { key: "amount", label: "Amount in naira (optional)", type: "number", half: true },
      { key: "note", label: "Narration (optional)", type: "text", half: true },
    ],
    // A link, not plain text: any phone camera opens a small page with the details and copy buttons.
    build: (v) =>
      buildPayLink({ accountName: v.accountName ?? "", bank: v.bank ?? "", accountNumber: v.accountNumber ?? "", amount: v.amount, note: v.note }),
    validate: (v) => {
      if (!v.accountName?.trim() || !v.bank?.trim()) return "Enter the account name and bank.";
      if (!/^\d{10}$/.test((v.accountNumber || "").replace(/\D/g, ""))) return "Nigerian account numbers have 10 digits.";
      return null;
    },
  },
  {
    kind: "event",
    name: "Event",
    blurb: "Add to calendar",
    fields: [
      { key: "title", label: "Event name", type: "text", required: true },
      { key: "start", label: "Starts", type: "datetime-local", required: true, half: true },
      { key: "end", label: "Ends", type: "datetime-local", half: true },
      { key: "location", label: "Venue", type: "text" },
      { key: "details", label: "Details", type: "textarea" },
    ],
    build: (v) =>
      [
        "BEGIN:VEVENT",
        `SUMMARY:${vEscape(v.title)}`,
        `DTSTART:${icsDate(v.start)}`,
        v.end && `DTEND:${icsDate(v.end)}`,
        v.location?.trim() && `LOCATION:${vEscape(v.location)}`,
        v.details?.trim() && `DESCRIPTION:${vEscape(v.details)}`,
        "END:VEVENT",
      ]
        .filter(Boolean)
        .join("\r\n"),
    validate: (v) => {
      if (!v.title?.trim() || !v.start) return "Enter the event name and start time.";
      if (v.end && v.end < v.start) return "The end time is before the start time.";
      return null;
    },
  },
  {
    kind: "phone",
    name: "Call",
    blurb: "Dial a number",
    fields: [{ key: "number", label: "Phone number", type: "tel", placeholder: "0803 000 0000", required: true }],
    build: (v) => `tel:+${intlDigits(v.number)}`,
    validate: (v) => (intlDigits(v.number || "").length >= 10 ? null : "Enter a phone number."),
  },
  {
    kind: "sms",
    name: "SMS",
    blurb: "Pre-written text",
    fields: [
      { key: "number", label: "Phone number", type: "tel", required: true },
      { key: "message", label: "Message", type: "textarea" },
    ],
    build: (v) => `SMSTO:+${intlDigits(v.number)}:${v.message || ""}`,
    validate: (v) => (intlDigits(v.number || "").length >= 10 ? null : "Enter a phone number."),
  },
  {
    kind: "email",
    name: "Email",
    blurb: "Pre-filled email",
    fields: [
      { key: "to", label: "Send to", type: "email", required: true },
      { key: "subject", label: "Subject", type: "text" },
      { key: "body", label: "Message", type: "textarea" },
    ],
    build: (v) => {
      const params = new URLSearchParams();
      if (v.subject?.trim()) params.set("subject", v.subject.trim());
      if (v.body?.trim()) params.set("body", v.body.trim());
      const q = params.toString().replace(/\+/g, "%20");
      return `mailto:${v.to.trim()}${q ? `?${q}` : ""}`;
    },
    validate: (v) => (EMAIL_RE.test(v.to?.trim() || "") ? null : "Enter a valid email address."),
  },
  {
    kind: "location",
    name: "Location",
    blurb: "Open in Maps",
    fields: [{ key: "query", label: "Address or place", type: "text", placeholder: "12 Admiralty Way, Lekki, Lagos", required: true }],
    build: (v) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.query.trim())}`,
    validate: (v) => (v.query?.trim() ? null : "Enter an address or place name."),
  },
  {
    kind: "page",
    name: "Link page",
    blurb: "Links, menu, socials",
    fields: [],
    build: () => "",
    pro: true,
  },
  {
    kind: "sequence",
    name: "Message series",
    blurb: "New message each scan",
    fields: [],
    build: () => "",
    pro: true,
  },
];

export const KIND_MAP = Object.fromEntries(KINDS.map((k) => [k.kind, k])) as Record<ContentKind, KindDef>;

export function defaultValues(kind: ContentKind): Record<string, string> {
  if (kind === "whatsapp") return { mode: "chat" };
  if (kind === "wifi") return { security: "WPA", hidden: "false" };
  return {};
}

/* ---------- Understanding scanned content (used by the Scan tab) ---------- */

export type ScanMeaning =
  | { type: "url"; url: string; label: string }
  | { type: "protected-barcode"; id: string }
  | { type: "wifi"; ssid: string; password: string }
  | { type: "contact"; name: string }
  | { type: "bank"; accountNumber: string; bank: string; accountName: string; amount?: string; note?: string }
  | { type: "payment"; code: PaymentCode }
  | { type: "phone"; number: string }
  | { type: "email"; address: string }
  | { type: "text" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function interpretScan(raw: string): ScanMeaning {
  const value = raw.trim();
  if (UUID_RE.test(value)) return { type: "protected-barcode", id: value };
  const payment = readPaymentCode(value);
  if (payment) return { type: "payment", code: payment };
  const payLink = readPayLink(value);
  if (payLink) return { type: "bank", ...payLink };
  if (/^https?:\/\//i.test(value)) {
    try {
      return { type: "url", url: value, label: new URL(value).hostname.replace(/^www\./, "") };
    } catch {
      return { type: "text" };
    }
  }
  if (/^WIFI:/i.test(value)) {
    const ssid = /S:((?:\\.|[^;])*)/.exec(value)?.[1]?.replace(/\\(.)/g, "$1") || "";
    const password = /P:((?:\\.|[^;])*)/.exec(value)?.[1]?.replace(/\\(.)/g, "$1") || "";
    return { type: "wifi", ssid, password };
  }
  if (/^BEGIN:VCARD/i.test(value)) {
    const name = /\nFN:(.*)/i.exec(value)?.[1]?.trim().replace(/\\(.)/g, "$1") || "Contact";
    return { type: "contact", name };
  }
  const acct = /Account number:\s*(\d{10})/i.exec(value);
  if (acct) {
    return {
      type: "bank",
      accountNumber: acct[1],
      bank: /Bank:\s*(.*)/i.exec(value)?.[1]?.trim() || "",
      accountName: /Account name:\s*(.*)/i.exec(value)?.[1]?.trim() || "",
    };
  }
  if (/^tel:/i.test(value)) return { type: "phone", number: value.slice(4) };
  if (/^mailto:/i.test(value)) return { type: "email", address: value.slice(7).split("?")[0] };
  return { type: "text" };
}
