export function formatTimestamp(value: unknown): string {
  if (typeof value !== "string" || !value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return `${new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function formatClockTime(value: unknown): string {
  if (typeof value !== "string" || !value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-KE", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

export function formatStatus(value: unknown): string {
  if (typeof value !== "string" || !value) return "Unknown";
  if (value === "CLOSED") return "Closed (legacy cancellation)";
  return value.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export function formatMoney(value: string | number, currency: string): string {
  const raw = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return `${currency} ${raw}`;

  const integer = BigInt(`${match[1]}${match[2]}`);
  const formatted = new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    maximumFractionDigits: 0,
  }).format(integer);
  const fraction = (match[3] ?? "").padEnd(2, "0");
  return /[1-9]/.test(fraction) ? `${formatted}.${fraction}` : formatted;
}
