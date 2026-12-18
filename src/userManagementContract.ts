export interface ManagedUser {
  id: string; tenant_id: string; username: string; email: string | null; status: string;
  roles: string[]; email_verified: boolean; onboarding_completed: boolean; mfa_enabled: boolean; created_at: string;
}
export interface UserDirectory { items: ManagedUser[]; total: number; limit: number; offset: number }
export interface ManagedRole { name: string; scope: string; permissions: string[] }
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

export function parseUserDirectory(value: unknown): UserDirectory {
  if (!record(value) || !Array.isArray(value.items) || !count(value.total) || !count(value.limit) || !count(value.offset)
    || !value.items.every((item) => record(item) && [item.id, item.tenant_id, item.username, item.status, item.created_at].every((v) => typeof v === "string" && v.length > 0)
      && (item.email === null || typeof item.email === "string") && strings(item.roles)
      && [item.email_verified, item.onboarding_completed, item.mfa_enabled].every((v) => typeof v === "boolean"))) {
    throw new Error("The user directory returned an invalid response.");
  }
  return value as unknown as UserDirectory;
}

export function parseManagedRoles(value: unknown): ManagedRole[] {
  if (!record(value) || !Array.isArray(value.items) || !value.items.every((item) => record(item)
    && typeof item.name === "string" && ["platform", "tenant"].includes(String(item.scope)) && strings(item.permissions))) {
    throw new Error("The role catalogue returned an invalid response.");
  }
  return value.items as unknown as ManagedRole[];
}

const accountActionTargets = {
  suspend: "suspended",
  disable: "disabled",
  restore: "active",
} as const;

export type AccountAction = keyof typeof accountActionTargets;

export function availableAccountActions(user: ManagedUser, currentUserId: string): AccountAction[] {
  if (user.id === currentUserId || user.roles.includes("super-admin")) return [];
  if (user.status === "active" || user.status === "locked") return ["suspend", "disable"];
  if (["suspended", "disabled", "deactivated", "deletion_pending"].includes(user.status)) return ["restore"];
  return [];
}

export function assertAccountTransitionReceipt(value: unknown, target: ManagedUser, action: AccountAction): void {
  if (!record(value) || value.status !== "success" || !record(value.data)
    || value.data.user_id !== target.id || value.data.status !== accountActionTargets[action]) {
    throw new Error("The API did not confirm the expected account change. Refresh the account before retrying.");
  }
}
