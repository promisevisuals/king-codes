/**
 * Low-level access to the dedicated King Codes Supabase project.
 * No fallback database: missing configuration is an explicit error.
 */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const GATEWAY = import.meta.env.VITE_KING_CODES_GATEWAY as string | undefined;
const SESSION_KEY = "king-codes-session-v1";
/**
 * King Codes moved from king-codes.vercel.app to kingcodes.promisevisuals.com.
 * Visitors to the old address are forwarded to the same page, still signed in:
 * the saved sign-in (and the staff check-in device id) travel in the address hash,
 * which never reaches any server, and are picked up below on the new address.
 * Runs as soon as this module loads, before anything else reads the session.
 */
export const NEW_HOME = "https://kingcodes.promisevisuals.com";
const OLD_HOSTS = ["king-codes.vercel.app", "king-codes-beacon-hill-academy.vercel.app"];
const MOVE_KEY = "kc_move";
const DEVICE_ID_KEY = "kc-device-id";

export function isOldHome() {
  return typeof window !== "undefined" && OLD_HOSTS.includes(window.location.hostname);
}

if (typeof window !== "undefined") {
  try {
    const { pathname, search, hash } = window.location;
    if (isOldHome()) {
      let next = hash;
      // Sign-in and password-reset links already carry their own sign-in.
      if (!hash.includes("access_token") && !hash.includes("error_description")) {
        const session = localStorage.getItem(SESSION_KEY);
        const device = localStorage.getItem(DEVICE_ID_KEY);
        const p = new URLSearchParams();
        if (session) p.set(MOVE_KEY, session);
        if (device) p.set("kc_dev", device);
        if (session || device) next = "#" + p.toString();
        localStorage.removeItem(SESSION_KEY);
      }
      window.location.replace(NEW_HOME + pathname + search + next);
    } else if (hash.includes(MOVE_KEY + "=") || hash.includes("kc_dev=")) {
      const p = new URLSearchParams(hash.slice(1));
      const session = p.get(MOVE_KEY);
      const device = p.get("kc_dev");
      if (session && JSON.parse(session)?.refresh_token) localStorage.setItem(SESSION_KEY, session);
      if (device && !localStorage.getItem(DEVICE_ID_KEY)) localStorage.setItem(DEVICE_ID_KEY, device);
      window.history.replaceState(null, "", pathname + search);
    }
  } catch {
    /* private mode or bad hash: carry on normally */
  }
}

/** Refresh this many seconds before the access token expires. */
const REFRESH_MARGIN_S = 90;

export type KCUser = {
  id: string;
  email?: string;
  app_metadata?: { role?: string };
  user_metadata?: { full_name?: string };
};
export type KCSession = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in?: number;
  user: KCUser;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export function config() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new ApiError(
      "King Codes account services are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
    );
  }
  return { url: SUPABASE_URL.replace(/\/$/, ""), key: SUPABASE_KEY };
}

export function isConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY && GATEWAY);
}

/* ---------------- session storage + change events ---------------- */

type Listener = (session: KCSession | null) => void;
const listeners = new Set<Listener>();

export function onSessionChange(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSession(): KCSession | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const value = localStorage.getItem(SESSION_KEY);
    return value ? (JSON.parse(value) as KCSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(value: KCSession | null) {
  const normalised =
    value && !value.expires_at && value.expires_in
      ? { ...value, expires_at: Math.floor(Date.now() / 1000) + value.expires_in }
      : value;
  try {
    if (normalised) localStorage.setItem(SESSION_KEY, JSON.stringify(normalised));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
  listeners.forEach((listener) => listener(normalised));
}

// Keep tabs in sync: signing out in one tab signs out everywhere.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === SESSION_KEY) listeners.forEach((l) => l(getSession()));
  });
}

function errorText(data: Record<string, unknown>, fallback: string) {
  const value = data.error_description || data.msg || data.message || data.error;
  return typeof value === "string" && value ? value : fallback;
}

export async function authRequest(path: string, body: unknown, token?: string, method = "POST") {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(errorText(data, "Account request failed."), response.status);
  return data;
}

/* One refresh at a time, shared by every caller. */
let refreshing: Promise<KCSession | null> | null = null;

async function refreshSession(current: KCSession): Promise<KCSession | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const next = (await authRequest("token?grant_type=refresh_token", {
          refresh_token: current.refresh_token,
        })) as unknown as KCSession;
        saveSession(next);
        return getSession();
      } catch (error) {
        // Only a rejected refresh token ends the session; a network blip keeps it.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) saveSession(null);
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

/** Returns a session whose access token is valid for at least the refresh margin. */
export async function getValidSession(): Promise<KCSession | null> {
  const session = getSession();
  if (!session) return null;
  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - now > REFRESH_MARGIN_S) return session;
  return (await refreshSession(session)) ?? getSession();
}

export async function requireSession(message = "Sign in to continue."): Promise<KCSession> {
  const session = await getValidSession();
  if (!session) throw new ApiError(message, 401);
  return session;
}

/* ---------------- PostgREST ---------------- */

export async function rest<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, key } = config();
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("apikey", key);
    headers.set("Content-Type", "application/json");
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${url}/rest/v1/${path}`, { ...init, headers });
  };
  let session = await getValidSession();
  let response = await send(session?.access_token || key);
  if (response.status === 401 && session?.refresh_token) {
    session = await refreshSession(session);
    if (session) response = await send(session.access_token);
  }
  const body = await response.text();
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      message = errorText(parsed, message);
    } catch {
      if (body) message = body.slice(0, 200);
    }
    throw new ApiError(friendlyDbError(message), response.status);
  }
  return (body ? JSON.parse(body) : null) as T;
}

function friendlyDbError(message: string) {
  if (/row-level security|permission denied/i.test(message)) {
    return "Your plan doesn't include this yet, or you don't have access to it.";
  }
  if (/duplicate key/i.test(message)) return "That already exists. Use a different value.";
  return message;
}

/* ---------------- Edge Function gateway ---------------- */

export async function gateway<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
  options: { auth?: "user" | "public"; signInMessage?: string } = {},
): Promise<T> {
  if (!GATEWAY) {
    throw new ApiError("King Codes services are not configured. Set VITE_KING_CODES_GATEWAY.");
  }
  const { key } = config();
  let token = key;
  if (options.auth === "user") {
    token = (await requireSession(options.signInMessage)).access_token;
  }
  const response = await fetch(GATEWAY, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(errorText(data, "Request failed. Try again."), response.status);
  return data as T;
}

export function siteOrigin() {
  return typeof window !== "undefined" ? window.location.origin : NEW_HOME;
}
