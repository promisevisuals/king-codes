import type { PublicPage } from "@/lib/api/codes";
import type { QrDesign } from "@/lib/qr/design";

/** Hands a saved code from "My codes" to the Create screen. */
export const OPEN_KEY = "kc-open";

export type OpenRequest = {
  payload: string;
  label: string;
  code_type: string;
  content_kind?: string | null;
  design?: QrDesign | null;
  id?: string;
  page?: PublicPage;
};

export function openInCreate(request: OpenRequest) {
  try {
    sessionStorage.setItem(OPEN_KEY, JSON.stringify(request));
  } catch {
    /* ignore */
  }
}
