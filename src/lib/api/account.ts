import { gateway, getSession, rest } from "./core";

/* ---------- Plans ---------- */

export type Plan = "free" | "pro" | "business";
export type Subscription = {
  plan: string;
  status: string;
  expires_at: string | null;
  grace_until: string | null;
  billing_period?: string | null;
};

export async function getSubscription(): Promise<Subscription> {
  const rows = await rest<Subscription[]>(
    "king_codes_subscriptions?select=plan,status,expires_at,grace_until,billing_period&limit=1",
  );
  return rows?.[0] ?? { plan: "free", status: "free", expires_at: null, grace_until: null };
}

export function effectivePlan(sub: Subscription | null): Plan {
  if (!sub) return "free";
  const ends = [sub.expires_at, sub.grace_until].filter(Boolean).map((d) => new Date(d as string).getTime());
  const valid = sub.status === "active" && ends.length > 0 && Math.max(...ends) > Date.now();
  return valid && (sub.plan === "pro" || sub.plan === "business") ? sub.plan : "free";
}

export type KCBillingConfig = {
  pro_monthly_ngn: number;
  pro_yearly_ngn: number;
  business_monthly_ngn: number;
  business_yearly_ngn: number;
  business_employee_limit: number;
  grace_period_days: number;
  monthly_days: number;
  yearly_days: number;
  payment_enabled: boolean;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
};

export const DEFAULT_PRICES: KCBillingConfig = {
  pro_monthly_ngn: 2500,
  pro_yearly_ngn: 25000,
  business_monthly_ngn: 9500,
  business_yearly_ngn: 95000,
  business_employee_limit: 50,
  grace_period_days: 3,
  monthly_days: 30,
  yearly_days: 365,
  payment_enabled: false,
  bank_name: null,
  account_name: null,
  account_number: null,
};

export async function getBillingConfig() {
  return gateway<KCBillingConfig>("billing-config");
}

export async function submitPayment(plan: "pro" | "business", period: "monthly" | "yearly", amount: number, reference: string) {
  return gateway("submit-payment", { plan, billing_period: period, amount, reference: reference.trim() }, { auth: "user" });
}

/* ---------- Analytics ---------- */

export type AnalyticsEvent = {
  id: string;
  event_type: "created" | "scan" | "download" | "print" | "share" | "unlock";
  occurred_at: string;
  code_id: string | null;
  metadata: Record<string, unknown> | null;
};

export async function logAnalytics(
  event_type: AnalyticsEvent["event_type"],
  code_id?: string | null,
  metadata: Record<string, unknown> = {},
) {
  const session = getSession();
  if (!session) return;
  try {
    await rest("king_codes_analytics_events", {
      method: "POST",
      body: JSON.stringify({ owner_id: session.user.id, code_id: code_id || null, event_type, metadata }),
    });
  } catch {
    /* analytics must never break the main action */
  }
}

export async function getAnalytics(days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  return rest<AnalyticsEvent[]>(
    `king_codes_analytics_events?select=id,event_type,occurred_at,code_id,metadata&occurred_at=gte.${encodeURIComponent(since)}&order=occurred_at.desc&limit=5000`,
  );
}

/* ---------- Support ---------- */

export async function createSupportTicket(subject: string, message: string) {
  return gateway("create-support-ticket", { subject, message }, { auth: "user" });
}

/* ---------- Admin ---------- */

export type KCPaymentRequest = {
  id: string;
  user_id: string;
  plan: "pro" | "business";
  billing_period: "monthly" | "yearly";
  amount: number;
  payment_reference: string;
  status: string;
  created_at: string;
};
export type KCAdminUser = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  role: string;
  display_name: string;
  account_type: string;
  subscription: Subscription & { billing_period: string | null; starts_at: string | null };
};
export type KCSupportTicket = {
  id: string;
  user_id: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};
export type KCAdminOverview = {
  users: KCAdminUser[];
  payments: KCPaymentRequest[];
  tickets: KCSupportTicket[];
  total_users: number;
};

const adminCall = <T,>(action: string, extra: Record<string, unknown> = {}) =>
  gateway<T>(action, extra, { auth: "user" });

export const adminGetOverview = () => adminCall<KCAdminOverview>("admin-overview");
export const adminReviewPayment = (id: string, decision: "approved" | "rejected") =>
  adminCall("admin-review-payment", { id, decision });
export const adminSetSubscription = (
  user_id: string,
  plan: Plan,
  status: "free" | "active" | "expired",
  days = 30,
  billing_period: "monthly" | "yearly" = "monthly",
) => adminCall("admin-set-subscription", { user_id, plan, status, days, billing_period });
export const adminUpdateTicket = (id: string, status: KCSupportTicket["status"], admin_note = "") =>
  adminCall("admin-update-ticket", { id, status, admin_note });
export const adminUpdateBilling = (input: {
  pro_monthly_ngn: number;
  pro_yearly_ngn: number;
  business_monthly_ngn: number;
  business_yearly_ngn: number;
  payment_enabled: boolean;
  bank_name: string;
  account_name: string;
  account_number: string;
}) => adminCall("admin-update-billing", input);
