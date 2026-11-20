import { authRequest, config, gateway, getSession, saveSession, siteOrigin, type KCSession } from "./core";
import { claimDevice, DeviceLockedError, endThisSession, lockedMessage, releaseDevice } from "./device";

export async function signUp(email: string, password: string, fullName: string) {
  return gateway<{ pending: true }>("signup-email-otp", {
    email: email.trim(),
    password,
    full_name: fullName.trim(),
  });
}

export async function verifySignupOtp(email: string, token: string) {
  const data = (await authRequest("verify", { email: email.trim(), token, type: "signup" })) as unknown as KCSession;
  saveSession(data);
  return data;
}

export async function signIn(email: string, password: string) {
  const data = (await authRequest("token?grant_type=password", {
    email: email.trim(),
    password,
  })) as unknown as KCSession;
  const claim = await claimDevice(data.access_token);
  if (!claim.ok) {
    await endThisSession(data.access_token);
    throw new DeviceLockedError(lockedMessage(claim));
  }
  saveSession(data);
  return data;
}

export async function requestPasswordReset(email: string) {
  await authRequest("recover", { email: email.trim(), redirect_to: `${siteOrigin()}/app/account` });
}

export async function updatePassword(accessToken: string, password: string) {
  config();
  await authRequest("user", { password }, accessToken, "PUT");
}

/** Frees the paid plan for another device, ends this session on the server, then clears it here. */
export async function signOut() {
  const session = getSession();
  await releaseDevice();
  if (session) await endThisSession(session.access_token);
  else saveSession(null);
}
