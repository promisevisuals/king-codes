const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const GATEWAY = import.meta.env.VITE_KING_CODES_GATEWAY as string | undefined;
const SESSION_KEY = "king-codes-session-v1";

export type KCUser = { id: string; email?: string; app_metadata?: { role?: string }; user_metadata?: { full_name?: string } };
export type KCSession = { access_token: string; refresh_token: string; expires_at?: number; user: KCUser };
export type SavedCode = { id: string; label: string; code_type: string; payload: string; created_at: string };

function config() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("King Codes account services are not configured. Set the dedicated King Codes Supabase URL and anon key.");
  return { url: SUPABASE_URL.replace(/\/$/, ""), key: SUPABASE_KEY };
}
export function getSession(): KCSession | null {
  try {
    const value = localStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) as KCSession : null;
  } catch { return null; }
}
function saveSession(value: KCSession | null) {
  if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value));
  else localStorage.removeItem(SESSION_KEY);
}
async function authRequest(path: string, body: unknown) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: key }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || "Account request failed.");
  return data;
}
export async function signUp(email: string, password: string, fullName: string) {
  if (!GATEWAY) throw new Error("Signup verification is not configured.");
  const { key } = config();
  const response = await fetch(GATEWAY, { method: "POST", headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ action: "signup-email-otp", email: email.trim(), password, full_name: fullName.trim() }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not send verification code.");
  return data as { pending: true };
}
export async function verifySignupOtp(email: string, token: string) {
  const data = await authRequest("verify", { email: email.trim(), token, type: "signup" });
  saveSession(data as KCSession);
  return data as KCSession;
}
export async function signIn(email: string, password: string) {
  const data = await authRequest("token?grant_type=password", { email, password });
  saveSession(data as KCSession);
  return data as KCSession;
}
export async function requestPasswordReset(email: string) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/recover`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key },
    body: JSON.stringify({ email: email.trim(), redirect_to: window.location.origin }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || "Could not send the password reset email.");
}
export async function updatePassword(accessToken: string, password: string) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/user`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || "Could not update your password.");
}

export function signOut() { saveSession(null); }
async function rest(path: string, init: RequestInit = {}) {
  const { url, key } = config();
  const send = async (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("apikey", key);
    headers.set("Content-Type", "application/json");
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${url}/rest/v1/${path}`, { ...init, headers });
  };
  let session = getSession();
  let response = await send(session?.access_token || key);
  if (response.status === 401 && session?.refresh_token) {
    try {
      const refreshed = await authRequest("token?grant_type=refresh_token", { refresh_token: session.refresh_token }) as KCSession;
      saveSession(refreshed);
      session = refreshed;
      response = await send(session.access_token);
    } catch { saveSession(null); }
  }
  const body = await response.text();
  if (!response.ok) throw new Error(body || `Request failed (${response.status}).`);
  return body ? JSON.parse(body) : null;
}
export async function saveCode(label: string, codeType: string, payload: string) {
  const rows = await rest("king_codes_codes?select=id,label,code_type,payload,created_at", {
    method: "POST", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ label, code_type: codeType, payload }),
  });
  return rows[0] as SavedCode;
}
export async function listCodes() {
  return await rest("king_codes_codes?select=id,label,code_type,payload,created_at&order=created_at.desc") as SavedCode[];
}
export async function deleteCode(id: string) {
  await rest(`king_codes_codes?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}
export async function deleteAllCodes(userId: string) {
  await rest(`king_codes_codes?user_id=eq.${encodeURIComponent(userId)}`, { method: "DELETE" });
}
export async function createProtectedCode(label: string, payload: string, pin: string) {
  const session = getSession();
  if (!session) throw new Error("Sign in to create a protected code.");
  if (!GATEWAY) throw new Error("King Codes PIN service is not configured. Set VITE_KING_CODES_GATEWAY; no fallback database is used.");
  const response = await fetch(GATEWAY, { method: "POST", headers: { "Content-Type": "application/json", apikey: config().key, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: "create-protected", label, payload, pin }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not create protected code.");
  return data as { id: string; label: string; created_at: string };
}
export async function createProtectedBarcode(label:string,payload:string,pin:string) {
 const session=getSession(); if(!session)throw new Error("Sign in to create a protected barcode.");
 if(!GATEWAY)throw new Error("King Codes PIN service is not configured.");
 const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:config().key,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"create-protected-barcode",label,payload,pin})});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not create protected barcode.");
 return data as {id:string;label:string};
}
export async function resolveProtectedBarcode(id:string,pin:string) {
 if(!GATEWAY)throw new Error("Protected-barcode service is not configured.");
 const {key}=config();
 const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${key}`},body:JSON.stringify({action:"resolve-barcode",id,pin})});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not unlock this barcode.");
 return data as {label:string;payload:string};
}
export async function resolveProtectedCode(id: string, pin: string) {
  if (!GATEWAY) throw new Error("Protected-code service is not configured.");
  const { key } = config();
  const response = await fetch(GATEWAY, { method: "POST", headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ action: "resolve", id, pin }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not open this code.");
  return data as { label: string; payload: string };
}
export type KCDynamicLink = { id:string; slug:string; label:string; destination_url:string; max_scans:number|null; expires_at:string|null; scan_count:number; created_at:string; short_url?:string };
export async function createDynamicLink(label:string,destinationUrl:string,maxScans:number|null,expiresAt:string|null) {
  if(!GATEWAY) throw new Error("Dynamic QR service is not configured.");
  const {key}=config(),session=getSession(); if(!session) throw new Error("Sign in first.");
  const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"create-dynamic",label,destination_url:destinationUrl,max_scans:maxScans,expires_at:expiresAt})});
  const data=await response.json(); if(!response.ok) throw new Error(data.error||"Could not create dynamic QR.");
  return data as KCDynamicLink;
}
export async function updateDynamicLink(id:string,label:string,destinationUrl:string) {
  if(!GATEWAY) throw new Error("Dynamic QR service is not configured.");
  const {key}=config(),session=getSession(); if(!session) throw new Error("Sign in first.");
  const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"update-dynamic",id,label,destination_url:destinationUrl})});
  const data=await response.json(); if(!response.ok) throw new Error(data.error||"Could not update dynamic QR.");
  return data as KCDynamicLink;
}
export async function listDynamicLinks() {
  return await rest("king_codes_dynamic_links?select=id,slug,label,destination_url,max_scans,expires_at,scan_count,created_at&order=created_at.desc") as KCDynamicLink[];
}
export async function resolveDynamicLink(slug:string) {
  if(!GATEWAY) throw new Error("Dynamic QR service is not configured.");
  const {key}=config();
  const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${key}`},body:JSON.stringify({action:"resolve-dynamic",slug})});
  const data=await response.json(); if(!response.ok) throw new Error(data.error||"This dynamic QR link is unavailable.");
  return data as {redirect_url:string;scan_count:number};
}
export type KCOrganisation = { id: string; name: string; created_at: string };
export type KCEmployee = { id: string; full_name: string; employee_code: string; phone: string | null; active: boolean };
export async function createOrganisation(name: string) {
  const rows = await rest("king_codes_organisations?select=id,name,created_at", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name }) });
  return rows[0] as KCOrganisation;
}
export async function listOrganisations() {
  return await rest("king_codes_organisations?select=id,name,created_at&order=created_at.desc") as KCOrganisation[];
}
export async function addEmployee(organisationId: string, fullName: string, employeeCode: string, phone: string) {
  const rows = await rest("king_codes_employees?select=id,full_name,employee_code,phone,active", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ organisation_id: organisationId, full_name: fullName, employee_code: employeeCode, phone: phone || null }) });
  return rows[0] as KCEmployee;
}
export async function listEmployees(organisationId: string) {
  return await rest(`king_codes_employees?select=id,full_name,employee_code,phone,active&organisation_id=eq.${encodeURIComponent(organisationId)}&order=full_name.asc`) as KCEmployee[];
}
export async function markAttendance(organisationId: string, employeeId: string, day: string, method: "manual" | "code" | "qr" = "manual") {
  return await rest("king_codes_attendance?on_conflict=employee_id,attendance_day", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify({ organisation_id: organisationId, employee_id: employeeId, attendance_day: day, method }) });
}
export type KCBillingConfig = { pro_monthly_ngn:number; pro_yearly_ngn:number; business_monthly_ngn:number; business_yearly_ngn:number; business_employee_limit:number; grace_period_days:number; monthly_days:number; yearly_days:number; payment_enabled:boolean; bank_name:string|null; account_name:string|null; account_number:string|null };
export async function getBillingConfig(): Promise<KCBillingConfig> {
  if (!GATEWAY) throw new Error("King Codes billing service is not configured. Set VITE_KING_CODES_GATEWAY; no fallback database is used.");
  const {key}=config();
  const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${key}`},body:JSON.stringify({action:"billing-config"})});
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||"Could not load King Codes pricing.");
  return data as KCBillingConfig;
}
export async function submitPayment(plan: "pro" | "business", billingPeriod:"monthly"|"yearly", amount: number, reference: string) {
  const session=getSession(); if(!session) throw new Error("Sign in to submit a payment request.");
  if(!GATEWAY) throw new Error("King Codes payment service is unavailable.");
  const {key}=config();
  const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"submit-payment",plan,billing_period:billingPeriod,amount,reference:reference.trim()})});
  const data=await response.json(); if(!response.ok) throw new Error(data.error||"Could not submit your payment request."); return data;
}

export type KCPaymentRequest = {id:string;user_id:string;plan:"pro"|"business";billing_period:"monthly"|"yearly";amount:number;payment_reference:string;status:string;created_at:string};
export async function logAnalytics(event_type:"created"|"scan"|"download"|"print"|"share"|"unlock", code_id?:string|null, metadata:Record<string,unknown>={}) {
 const session=getSession(); if(!session)return;
 await rest("king_codes_analytics_events",{method:"POST",body:JSON.stringify({owner_id:session.user.id,code_id:code_id||null,event_type,metadata})});
}
export async function getAnalytics(days=30) {
 const since=new Date(Date.now()-days*86400000).toISOString();
 return await rest(`king_codes_analytics_events?select=id,event_type,occurred_at,code_id&occurred_at=gte.${encodeURIComponent(since)}&order=occurred_at.desc&limit=1000`) as {id:string;event_type:string;occurred_at:string;code_id:string|null}[];
}
export async function getAttendanceReport(organisationId:string,from:string,to:string) {
 return await rest(`king_codes_attendance?select=attendance_day,employee_id,method,check_in&organisation_id=eq.${encodeURIComponent(organisationId)}&attendance_day=gte.${from}&attendance_day=lte.${to}&order=attendance_day.desc`) as {attendance_day:string;employee_id:string;method:string;check_in:string}[];
}
async function adminGateway(action:string,extra:Record<string,unknown>={}) {
 const session=getSession(); if(!session)throw new Error("Sign in first.");
 const {key}=config();
 const response=await fetch(GATEWAY,{method:"POST",headers:{"Content-Type":"application/json",apikey:key,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action,...extra})});
 const data=await response.json(); if(!response.ok)throw new Error(data.error||"Administrator request failed."); return data;
}
export async function adminListPayments() { return (await adminGateway("admin-list-payments")).requests as KCPaymentRequest[]; }
export async function adminReviewPayment(id:string,decision:"approved"|"rejected") { return await adminGateway("admin-review-payment",{id,decision}); }

export async function getSubscription() {
 const rows=await rest("king_codes_subscriptions?select=plan,status,expires_at,grace_until&limit=1");
 return (rows?.[0]||{plan:"free",status:"free",expires_at:null,grace_until:null}) as {plan:string;status:string;expires_at:string|null;grace_until:string|null};
}

export type KCInventoryProduct = { id:string; name:string; sku:string; barcode_value:string; quantity:number; low_stock_threshold:number; unit:string; created_at:string; updated_at:string };
export async function listInventoryProducts() {
 return await rest("king_codes_inventory_products?select=id,name,sku,barcode_value,quantity,low_stock_threshold,unit,created_at,updated_at&order=name.asc") as KCInventoryProduct[];
}
export async function createInventoryProduct(input:{name:string;sku:string;barcode_value:string;quantity:number;low_stock_threshold:number;unit:string}) {
 const rows=await rest("king_codes_inventory_products?select=id,name,sku,barcode_value,quantity,low_stock_threshold,unit,created_at,updated_at",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(input)});
 return rows[0] as KCInventoryProduct;
}
export async function adjustInventoryStock(productId:string,delta:number,reason:string) {
 return await rest("rpc/king_codes_inventory_adjust_stock",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({p_product_id:productId,p_delta:delta,p_reason:reason})}) as KCInventoryProduct;
}


export type KCAdminUser = {id:string;email:string;created_at:string;last_sign_in_at:string|null;role:string;display_name:string;account_type:string;subscription:{plan:string;status:string;expires_at:string|null;billing_period:string|null;starts_at:string|null;grace_until:string|null}};
export type KCSupportTicket = {id:string;user_id:string;subject:string;message:string;status:"open"|"in_progress"|"resolved";admin_note:string|null;created_at:string;updated_at:string};
export type KCAdminOverview = {users:KCAdminUser[];payments:KCPaymentRequest[];tickets:KCSupportTicket[];total_users:number};
export async function adminGetOverview() { return await adminGateway("admin-overview") as KCAdminOverview; }
export async function adminSetSubscription(user_id:string,plan:"free"|"pro"|"business",status:"free"|"active"|"expired",days=30,billing_period:"monthly"|"yearly"="monthly") { return await adminGateway("admin-set-subscription",{user_id,plan,status,days,billing_period}); }
export async function adminUpdateTicket(id:string,status:"open"|"in_progress"|"resolved",admin_note="") { return await adminGateway("admin-update-ticket",{id,status,admin_note}); }
export async function adminUpdateBilling(input:{pro_monthly_ngn:number;pro_yearly_ngn:number;business_monthly_ngn:number;business_yearly_ngn:number;payment_enabled:boolean;bank_name:string;account_name:string;account_number:string}) { return await adminGateway("admin-update-billing",input); }
export async function createSupportTicket(subject:string,message:string) { return await adminGateway("create-support-ticket",{subject,message}); }
