import { gateway, rest, requireSession, getSession } from "./core";
import type { QrDesign } from "@/lib/qr/design";

export type CodeType = "qr" | "barcode" | "protected" | "protected_barcode" | "page";
export type SavedCode = {
  id: string;
  label: string;
  code_type: CodeType;
  payload: string;
  content_kind?: string | null;
  design?: QrDesign | null;
  created_at: string;
};

const SELECT = "id,label,code_type,payload,content_kind,design,created_at";
const SELECT_LEGACY = "id,label,code_type,payload,created_at";

/** New columns arrive with the 2026-11-19 migration; older databases still work. */
async function withLegacyFallback<T>(run: (select: string) => Promise<T>): Promise<T> {
  try {
    return await run(SELECT);
  } catch (error) {
    if (error instanceof Error && /content_kind|design|column/i.test(error.message)) return run(SELECT_LEGACY);
    throw error;
  }
}

export async function listCodes() {
  return withLegacyFallback((select) =>
    rest<SavedCode[]>(`king_codes_codes?select=${select}&order=created_at.desc&limit=500`),
  );
}

export async function saveCode(input: {
  label: string;
  codeType: "qr" | "barcode";
  payload: string;
  contentKind?: string;
  design?: QrDesign | null;
}) {
  await requireSession("Sign in to save codes to your account.");
  const full = { label: input.label, code_type: input.codeType, payload: input.payload, content_kind: input.contentKind ?? null, design: input.design ?? null };
  try {
    const rows = await rest<SavedCode[]>(`king_codes_codes?select=${SELECT}`, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(full),
    });
    return rows[0];
  } catch (error) {
    if (!(error instanceof Error && /content_kind|design|column/i.test(error.message))) throw error;
    const rows = await rest<SavedCode[]>(`king_codes_codes?select=${SELECT_LEGACY}`, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ label: input.label, code_type: input.codeType, payload: input.payload }),
    });
    return rows[0];
  }
}

export async function renameCode(id: string, label: string) {
  await rest(`king_codes_codes?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
}

export async function deleteCode(id: string) {
  await rest(`king_codes_codes?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function deleteAllCodes() {
  const session = getSession();
  if (!session) return;
  await rest(`king_codes_codes?user_id=eq.${encodeURIComponent(session.user.id)}`, { method: "DELETE" });
}

/* ---------- PIN-protected codes ---------- */

export async function createProtectedCode(label: string, payload: string, pin: string) {
  return gateway<{ id: string; label: string; created_at: string }>(
    "create-protected",
    { label, payload, pin },
    { auth: "user", signInMessage: "Sign in to create a protected code." },
  );
}

export async function createProtectedBarcode(label: string, payload: string, pin: string) {
  return gateway<{ id: string; label: string }>(
    "create-protected-barcode",
    { label, payload, pin },
    { auth: "user", signInMessage: "Sign in to create a protected barcode." },
  );
}

export async function resolveProtectedCode(id: string, pin: string) {
  return gateway<{ label: string; payload: string }>("resolve", { id, pin });
}

export async function resolveProtectedBarcode(id: string, pin: string) {
  return gateway<{ label: string; payload: string }>("resolve-barcode", { id, pin });
}

/* ---------- Dynamic QR ---------- */

export type KCDynamicLink = {
  id: string;
  slug: string;
  label: string;
  destination_url: string;
  max_scans: number | null;
  expires_at: string | null;
  scan_count: number;
  created_at: string;
  short_url?: string;
};

export async function createDynamicLink(label: string, destinationUrl: string, maxScans: number | null, expiresAt: string | null) {
  return gateway<KCDynamicLink>(
    "create-dynamic",
    { label, destination_url: destinationUrl, max_scans: maxScans, expires_at: expiresAt },
    { auth: "user", signInMessage: "Sign in to create a dynamic QR." },
  );
}

export async function updateDynamicLink(id: string, label: string, destinationUrl: string) {
  return gateway<KCDynamicLink>("update-dynamic", { id, label, destination_url: destinationUrl }, { auth: "user" });
}

export async function listDynamicLinks() {
  return rest<KCDynamicLink[]>(
    "king_codes_dynamic_links?select=id,slug,label,destination_url,max_scans,expires_at,scan_count,created_at&order=created_at.desc",
  );
}

export async function deleteDynamicLink(id: string) {
  await rest(`king_codes_dynamic_links?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------- Public pages (link-in-bio, menu) ---------- */

export type PageLink = { title: string; url: string };
export type MenuItem = { name: string; price: string; note?: string };
export type PublicPage = {
  title: string;
  bio: string;
  theme: "royal" | "ivory" | "emerald";
  links: PageLink[];
  menu: MenuItem[];
  whatsapp?: string;
};

export async function createPublicPage(label: string, page: PublicPage) {
  return gateway<{ id: string }>("create-page", { label, page }, { auth: "user", signInMessage: "Sign in to publish a page." });
}

export async function updatePublicPage(id: string, label: string, page: PublicPage) {
  return gateway<{ id: string }>("update-page", { id, label, page }, { auth: "user" });
}

export async function getPublicPage(id: string) {
  return gateway<{ label: string; page: PublicPage }>("public-page", { id });
}

/* ---------- Sequential QR: each scan shows the next message ---------- */

export type KCSequentialQr = { id: string; slug: string; label: string; messages: string[]; scan_count: number; active?: boolean; created_at: string; short_url?: string };

export async function createSequentialQr(label: string, messages: string[]) {
  return gateway<KCSequentialQr>("create-sequential", { label, messages }, { auth: "user", signInMessage: "Sign in to create a message series." });
}

export async function listSequentialQrs() {
  return rest<KCSequentialQr[]>("king_codes_sequential_qrs?select=id,slug,label,messages,scan_count,active,created_at&order=created_at.desc");
}

export async function resolveSequentialQr(slug: string) {
  return gateway<{ label: string; message: string; scan_number: number; total_messages: number }>("resolve-sequential", { slug });
}
