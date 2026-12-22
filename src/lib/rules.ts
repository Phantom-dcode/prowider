// Business rules for lead distribution. This is the single source of truth.
// Every service gets exactly 3 providers: `mandatory` + `extraSlots` chosen from `pool`.

export const MONTHLY_QUOTA = 10;
export const LEAD_PRICE_PLAN_PAISE = 99900; // ₹999 subscription, used by the payment simulation
export const SUBSCRIPTION_AMOUNT_PAISE = LEAD_PRICE_PLAN_PAISE;

export const SERVICE_CODES = ["SERVICE_1", "SERVICE_2", "SERVICE_3"] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export const SERVICE_LABELS: Record<ServiceCode, string> = {
  SERVICE_1: "Service 1",
  SERVICE_2: "Service 2",
  SERVICE_3: "Service 3",
};

export interface AllocationRule {
  mandatory: string[]; // provider codes that must receive every lead of this service
  pool: string[]; // provider codes eligible for the remaining slots (rotated fairly)
  extraSlots: number; // how many providers are chosen from the pool
}

export const ALLOCATION_RULES: Record<ServiceCode, AllocationRule> = {
  SERVICE_1: { mandatory: ["P1"], pool: ["P2", "P3", "P4"], extraSlots: 2 },
  SERVICE_2: { mandatory: ["P5"], pool: ["P6", "P7", "P8"], extraSlots: 2 },
  SERVICE_3: { mandatory: ["P1", "P4"], pool: ["P2", "P3", "P5", "P6", "P7", "P8"], extraSlots: 1 },
};

export const PROVIDER_SEED = [
  { code: "P1", name: "Provider 1", services: ["SERVICE_1", "SERVICE_3"] },
  { code: "P2", name: "Provider 2", services: ["SERVICE_1", "SERVICE_3"] },
  { code: "P3", name: "Provider 3", services: ["SERVICE_1", "SERVICE_3"] },
  { code: "P4", name: "Provider 4", services: ["SERVICE_1", "SERVICE_3"] },
  { code: "P5", name: "Provider 5", services: ["SERVICE_2", "SERVICE_3"] },
  { code: "P6", name: "Provider 6", services: ["SERVICE_2", "SERVICE_3"] },
  { code: "P7", name: "Provider 7", services: ["SERVICE_2", "SERVICE_3"] },
  { code: "P8", name: "Provider 8", services: ["SERVICE_2", "SERVICE_3"] },
] as const;

// Every rule must produce exactly three providers. Checked at import time so a bad edit fails fast.
for (const code of SERVICE_CODES) {
  const r = ALLOCATION_RULES[code];
  if (r.mandatory.length + r.extraSlots !== 3) throw new Error(`Rule for ${code} does not yield 3 providers`);
}
