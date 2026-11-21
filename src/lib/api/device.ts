import { authRequest, config, getSession, isOldHome, saveSession } from "./core";

/** Friendly name for this device, shown to the owner if they try to sign in elsewhere. */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "another device";
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua) ? "an iPhone" : /iPad/.test(ua) ? "an iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "an Android phone" : "an Android tablet")
    : /Macintosh/.test(ua) ? "a Mac" : /Windows/.test(ua) ? "a Windows computer" : /Linux/.test(ua) ? "a Linux computer" : "another device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${kind} (${browser})` : kind;
}

export type ClaimResult = { ok: boolean; device?: string; last_seen?: string };

export class DeviceLockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeviceLockedError";
  }
}

const LOCK_MSG = "kc-device-lock";

async function callRpc(fn: string, token: string, body: Record<string, unknown> = {}) {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`rpc ${fn} failed`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** Claim (or refresh) this device's hold on a paid plan. Never locks anyone out because of a network blip. */
export async function claimDevice(token: string): Promise<ClaimResult> {
  if (isOldHome()) return { ok: true }; // the old address only forwards to the new one
  try {
    const data = (await callRpc("king_codes_device_claim", token, { p_label: deviceLabel() })) as ClaimResult | null;
    return data ?? { ok: true };
  } catch {
    return { ok: true };
  }
}

export function lockedMessage(r: ClaimResult) {
  return `Your King Codes plan is already in use on ${r.device || "another device"}. Each plan works on one device at a time — sign out there, then you can continue here.`;
}

/** End only this device's session (other devices stay signed in). */
export async function endThisSession(token: string) {
  try {
    await authRequest("logout?scope=local", {}, token);
  } catch {
    /* already ended */
  }
  saveSession(null);
}

export async function releaseDevice() {
  const session = getSession();
  if (!session) return;
  try {
    await callRpc("king_codes_device_release", session.access_token);
  } catch {
    /* best effort */
  }
}

export function rememberLocked(r: ClaimResult) {
  try {
    sessionStorage.setItem(LOCK_MSG, lockedMessage(r));
  } catch {
    /* private mode */
  }
}

export function takeLockedMessage(): string {
  try {
    const m = sessionStorage.getItem(LOCK_MSG) || "";
    sessionStorage.removeItem(LOCK_MSG);
    return m;
  } catch {
    return "";
  }
}
