import { gateway, rest } from "./core";

export type KCOrganisation = {
  id: string;
  name: string;
  created_at: string;
  checkin_secret?: string | null;
  work_start?: string | null;
  late_grace_minutes?: number | null;
  timezone?: string | null;
  require_rotating?: boolean | null;
};
export type KCEmployee = {
  id: string;
  full_name: string;
  employee_code: string;
  phone: string | null;
  active: boolean;
};
export type AttendanceRow = {
  attendance_day: string;
  employee_id: string;
  method: string;
  check_in: string;
  check_out?: string | null;
  is_late?: boolean | null;
  device_hash?: string | null;
};

const ORG_FULL = "id,name,created_at,checkin_secret,work_start,late_grace_minutes,timezone,require_rotating";
const ORG_BASIC = "id,name,created_at";

export async function listOrganisations() {
  try {
    return await rest<KCOrganisation[]>(`king_codes_organisations?select=${ORG_FULL}&order=created_at.asc`);
  } catch {
    return rest<KCOrganisation[]>(`king_codes_organisations?select=${ORG_BASIC}&order=created_at.asc`);
  }
}

export async function getOrganisation(id: string) {
  const rows = await rest<KCOrganisation[]>(`king_codes_organisations?select=${ORG_FULL}&id=eq.${encodeURIComponent(id)}`);
  return rows[0] ?? null;
}

export async function createOrganisation(name: string) {
  const rows = await rest<KCOrganisation[]>(`king_codes_organisations?select=${ORG_BASIC}`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ name }),
  });
  return rows[0];
}

export async function updateOrganisation(
  id: string,
  patch: Partial<Pick<KCOrganisation, "name" | "work_start" | "late_grace_minutes" | "timezone" | "require_rotating">>,
) {
  await rest(`king_codes_organisations?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function rotateCheckinSecret(id: string) {
  return gateway<{ ok: true }>("rotate-checkin-secret", { org_id: id }, { auth: "user" });
}

export async function listEmployees(organisationId: string) {
  return rest<KCEmployee[]>(
    `king_codes_employees?select=id,full_name,employee_code,phone,active&organisation_id=eq.${encodeURIComponent(organisationId)}&order=full_name.asc`,
  );
}

export async function addEmployee(organisationId: string, fullName: string, employeeCode: string, phone: string) {
  const rows = await rest<KCEmployee[]>("king_codes_employees?select=id,full_name,employee_code,phone,active", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ organisation_id: organisationId, full_name: fullName, employee_code: employeeCode, phone: phone || null }),
  });
  return rows[0];
}

export async function setEmployeeActive(id: string, active: boolean) {
  await rest(`king_codes_employees?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ active }) });
}

export async function markAttendance(organisationId: string, employeeId: string, day: string) {
  return rest("king_codes_attendance?on_conflict=employee_id,attendance_day", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({ organisation_id: organisationId, employee_id: employeeId, attendance_day: day, method: "manual" }),
  });
}

export async function getAttendanceReport(organisationId: string, from: string, to: string) {
  const base = `king_codes_attendance?organisation_id=eq.${encodeURIComponent(organisationId)}&attendance_day=gte.${from}&attendance_day=lte.${to}&order=attendance_day.desc`;
  try {
    return await rest<AttendanceRow[]>(`${base}&select=attendance_day,employee_id,method,check_in,check_out,is_late,device_hash`);
  } catch {
    return rest<AttendanceRow[]>(`${base}&select=attendance_day,employee_id,method,check_in`);
  }
}

/* ---------- Public staff check-in ---------- */

export type CheckinResult = {
  name: string;
  action: "in" | "out" | "done";
  time: string;
  late: boolean;
  organisation: string;
};

export async function staffCheckin(input: { org_id: string; employee_code: string; t?: string; s?: string; device_id: string }) {
  return gateway<CheckinResult>("attendance-checkin", input);
}

export async function checkinInfo(orgId: string) {
  return gateway<{ organisation: string }>("checkin-info", { org_id: orgId });
}

/* ---------- Inventory ---------- */

export type KCInventoryProduct = {
  id: string;
  name: string;
  sku: string;
  barcode_value: string;
  quantity: number;
  low_stock_threshold: number;
  unit: string;
  created_at: string;
  updated_at: string;
};
const PRODUCT = "id,name,sku,barcode_value,quantity,low_stock_threshold,unit,created_at,updated_at";

export async function listInventoryProducts() {
  return rest<KCInventoryProduct[]>(`king_codes_inventory_products?select=${PRODUCT}&order=name.asc`);
}

export async function createInventoryProduct(input: {
  name: string;
  sku: string;
  barcode_value: string;
  quantity: number;
  low_stock_threshold: number;
  unit: string;
}) {
  const rows = await rest<KCInventoryProduct[]>(`king_codes_inventory_products?select=${PRODUCT}`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(input),
  });
  return rows[0];
}

export async function adjustInventoryStock(productId: string, delta: number, reason: string) {
  return rest<KCInventoryProduct>("rpc/king_codes_inventory_adjust_stock", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ p_product_id: productId, p_delta: delta, p_reason: reason }),
  });
}

/** Products in your inventory whose barcode (or SKU) matches a scanned value. */
export async function findInventoryByBarcode(value: string) {
  const v = value.trim();
  const alt = v.length === 12 ? `0${v}` : v.length === 13 && v.startsWith("0") ? v.slice(1) : v;
  const q = (x: string) => encodeURIComponent(`"${x.replace(/"/g, "")}"`);
  return rest<KCInventoryProduct[]>(
    `king_codes_inventory_products?select=${PRODUCT}&or=(barcode_value.in.(${q(v)},${q(alt)}),sku.eq.${q(v)})&limit=5`,
  );
}
