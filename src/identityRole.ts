import { AdminApiError } from "./api";

export interface ControlCentreIdentity {
  id: string;
  username: string;
  role: "super-admin";
}

export function parseControlCentreIdentity(value: unknown): ControlCentreIdentity {
  if (
    value === null
    || typeof value !== "object"
    || Array.isArray(value)
    || typeof (value as Record<string, unknown>).id !== "string"
    || typeof (value as Record<string, unknown>).username !== "string"
    || (value as Record<string, unknown>).role !== "super-admin"
  ) {
    throw new AdminApiError("This account does not have platform administrator access.", 403);
  }
  return {
    id: (value as Record<string, string>).id,
    username: (value as Record<string, string>).username,
    role: "super-admin",
  };
}
