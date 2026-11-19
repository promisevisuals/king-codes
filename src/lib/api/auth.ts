import { authRequest, config, gateway, saveSession, siteOrigin, type KCSession } from "./core";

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

export function signOut() {
  saveSession(null);
}
