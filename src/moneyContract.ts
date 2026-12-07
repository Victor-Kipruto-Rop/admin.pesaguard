export function parseOptionalAmounts(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The API returned an invalid currency breakdown.");
  }
  const entries = Object.entries(value);
  if (!entries.every(([currency, amount]) => /^[A-Z]{3}$/.test(currency)
    && typeof amount === "string" && /^-?\d+(?:\.\d{1,2})?$/.test(amount))) {
    throw new Error("The API must return exact decimal amounts and currency codes.");
  }
  return Object.fromEntries(entries) as Record<string, string>;
}
