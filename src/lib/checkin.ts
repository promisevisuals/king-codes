/** Rotating staff check-in codes: HMAC-SHA256(secret, "<orgId>.<window>"), verified by the gateway. */
export const CHECKIN_WINDOW_MS = 30_000;

export function currentWindow(now = Date.now()) {
  return Math.floor(now / CHECKIN_WINDOW_MS);
}

export async function checkinSignature(secretHex: string, orgId: string, window: number | "static") {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secretHex), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${orgId}.${window}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

const DEVICE_KEY = "kc-device-id";
export function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "unknown-device";
  }
}
