const ADMIN_HOSTS = new Set(["admin.pesaguard.co.ke", "staging-admin.pesaguard.co.ke"]);

/** Link only to verified HTTPS meeting destinations, not to sibling PesaGuard sites. */
export function meetingLinkForAdmin(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.replace(/\.+$/, "");
    if ((host === "pesaguard.co.ke" || host.endsWith(".pesaguard.co.ke")) && !ADMIN_HOSTS.has(host)) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Render the email faithfully without offering clickable destinations inside Admin. */
export function inertEmailPreview(html: string): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll("a, area").forEach(link => {
    for (const attribute of ["href", "xlink:href", "target", "ping", "download"]) {
      link.removeAttribute(attribute);
    }
  });
  document.querySelectorAll("base, meta[http-equiv='refresh' i]").forEach(element => element.remove());
  return `<!doctype html>${document.documentElement.outerHTML}`;
}
