import { inertEmailPreview } from "./adminNavigation";
import { useToastOutcome } from "./ToastNotifications";
import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Mail,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { AdminApiError, adminMutation, adminRequest } from "./api";
import "./email-studio.css";

type EmailStudioTemplate = {
  key: string;
  title: string;
  category: string;
  design: {
    code: string;
    layout: string;
    layout_label: string;
    motif: string;
    motif_label: string;
    palette: string;
    palette_label: string;
    label: string;
  };
  audience: string;
  schedule: string;
  secure_existing_flow: boolean;
  requires_opt_in: boolean;
  feature_gate: string | null;
  can_preview: boolean;
  can_test_send: boolean;
  subject: string;
  cta: string;
  required_fields: Array<{ key: string; label: string }>;
  optional_fields: Array<{ key: string; label: string }>;
  security_requirements: string[];
  important_notes: string[];
};

type EmailStudioCatalog = {
  version: string;
  recipient_verified: boolean;
  templates: EmailStudioTemplate[];
};

type EmailStudioPreview = {
  subject: string;
  text: string;
  html: string;
  sender_event: string;
};

type PreviewMode = "desktop" | "mobile" | "text";
type RequestState = "loading" | "ready" | "error";
const PAGE_SIZE = 15;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseCatalog(value: unknown): EmailStudioCatalog {
  if (
    !isRecord(value)
    || typeof value.version !== "string"
    || typeof value.recipient_verified !== "boolean"
    || !Array.isArray(value.templates)
    || value.templates.length === 0
  ) {
    throw new AdminApiError("The API returned an invalid email catalog.", 502);
  }
  const templates = value.templates.filter((entry): entry is EmailStudioTemplate => (
    isRecord(entry)
    && typeof entry.key === "string"
    && typeof entry.title === "string"
    && typeof entry.category === "string"
    && isRecord(entry.design)
    && typeof entry.design.code === "string"
    && typeof entry.design.layout === "string"
    && typeof entry.design.layout_label === "string"
    && typeof entry.design.motif === "string"
    && typeof entry.design.motif_label === "string"
    && typeof entry.design.palette === "string"
    && typeof entry.design.palette_label === "string"
    && typeof entry.design.label === "string"
    && typeof entry.audience === "string"
    && typeof entry.schedule === "string"
    && typeof entry.secure_existing_flow === "boolean"
    && typeof entry.requires_opt_in === "boolean"
    && (entry.feature_gate === null || typeof entry.feature_gate === "string")
    && typeof entry.can_preview === "boolean"
    && typeof entry.can_test_send === "boolean"
    && typeof entry.subject === "string"
    && typeof entry.cta === "string"
    && Array.isArray(entry.required_fields)
    && Array.isArray(entry.optional_fields)
    && Array.isArray(entry.security_requirements)
    && Array.isArray(entry.important_notes)
  ));
  if (templates.length !== value.templates.length) {
    throw new AdminApiError("The API returned an incomplete email catalog.", 502);
  }
  return { version: value.version, recipient_verified: value.recipient_verified, templates };
}

function parsePreview(value: unknown): EmailStudioPreview {
  if (
    !isRecord(value)
    || typeof value.subject !== "string"
    || typeof value.text !== "string"
    || typeof value.html !== "string"
    || typeof value.sender_event !== "string"
  ) {
    throw new AdminApiError("The API returned an invalid email preview.", 502);
  }
  return {
    subject: value.subject,
    text: value.text,
    html: value.html,
    sender_event: value.sender_event,
  };
}

function messageFor(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 401) {
    return "Your administrator session has expired. Sign in again to continue.";
  }
  if (error instanceof AdminApiError && error.status === 403) {
    return "Your account cannot access Email Studio or send test emails.";
  }
  if (error instanceof AdminApiError && error.status === 0) {
    return "The PesaGuard API is unreachable. No sample data is being shown.";
  }
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function TemplateAvailability({ template }: { template: EmailStudioTemplate }) {
  if (template.secure_existing_flow) return <span className="email-studio__tag email-studio__tag--locked">Protected flow</span>;
  if (template.feature_gate) return <span className="email-studio__tag email-studio__tag--paused">Billing gated</span>;
  if (template.requires_opt_in) return <span className="email-studio__tag email-studio__tag--optional">Opt-in</span>;
  return null;
}

interface EmailStudioProps {
  refreshKey: number;
  token: string;
  isDevelopmentPreview: boolean;
}

export function EmailStudio({ token, isDevelopmentPreview, refreshKey }: EmailStudioProps) {
  const [catalog, setCatalog] = useState<EmailStudioCatalog | null>(null);
  const [catalogState, setCatalogState] = useState<RequestState>(
    isDevelopmentPreview ? "error" : "loading",
  );
  const [catalogError, setCatalogError] = useState(
    isDevelopmentPreview
      ? "The canonical catalog and test sends require a real platform administrator session."
      : "",
  );
  const [selectedKey, setSelectedKey] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [listPage, setListPage] = useState(0);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");
  const [preview, setPreview] = useState<EmailStudioPreview | null>(null);
  const previewDocument = useMemo(() => preview ? inertEmailPreview(preview.html) : "", [preview]);
  const [previewState, setPreviewState] = useState<RequestState>("loading");
  const [previewError, setPreviewError] = useState("");
  const [sendPending, setSendPending] = useState(false);
  const [sendMessage, setSendMessage] = useState("");
  const [sendError, setSendError] = useState("");
  useToastOutcome({ error: sendError, success: sendMessage });
  const [sendReason, setSendReason] = useState("");

  useEffect(() => {
    if (isDevelopmentPreview) return;
    const controller = new AbortController();
    setCatalogState("loading");
    void adminRequest<unknown>("/api/v1/admin/email-studio/catalog", token, controller.signal)
      .then(parseCatalog)
      .then((response) => {
        setCatalog(response);
        setCatalogState("ready");
        setCatalogError("");
        setSelectedKey((current) => current || response.templates.find((item) => item.can_preview)?.key || "");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogState("error");
        setCatalogError(messageFor(error));
      });
    return () => controller.abort();
  }, [isDevelopmentPreview, token, refreshKey]);

  const categories = useMemo(
    () => [...new Set(catalog?.templates.map((template) => template.category) ?? [])],
    [catalog],
  );
  const filteredTemplates = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return (catalog?.templates ?? []).filter((template) => (
      (category === "all" || template.category === category)
      && (!normalizedQuery
        || template.title.toLowerCase().includes(normalizedQuery)
        || template.key.toLowerCase().includes(normalizedQuery)
        || template.audience.toLowerCase().includes(normalizedQuery))
    ));
  }, [catalog, category, query]);
  const pageCount = Math.max(1, Math.ceil(filteredTemplates.length / PAGE_SIZE));
  const visibleTemplates = filteredTemplates.slice(listPage * PAGE_SIZE, (listPage + 1) * PAGE_SIZE);
  const selectedTemplate = filteredTemplates.find((template) => template.key === selectedKey)
    ?? visibleTemplates[0]
    ?? filteredTemplates[0]
    ?? null;
  const canSend = Boolean(
    selectedTemplate?.can_test_send
    && catalog?.recipient_verified
    && !isDevelopmentPreview,
  ) && sendReason.trim().length >= 8;

  useEffect(() => {
    if (!selectedTemplate?.can_preview) {
      setPreview(null);
      setPreviewState("ready");
      setPreviewError("");
      return;
    }
    const controller = new AbortController();
    setPreview(null);
    setPreviewState("loading");
    setPreviewError("");
    void adminMutation<unknown>(
      "/api/v1/admin/email-studio/preview",
      token,
      { key: selectedTemplate.key },
      { signal: controller.signal },
    ).then(parsePreview).then((result) => {
      setPreview(result);
      setPreviewState("ready");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setPreviewState("error");
      setPreviewError(messageFor(error));
    });
    return () => controller.abort();
  }, [selectedTemplate?.can_preview, selectedTemplate?.key, token, refreshKey]);

  useEffect(() => {
    setSendMessage("");
    setSendError("");
    setSendReason("");
  }, [selectedTemplate?.key]);

  async function handleTestSend() {
    const reason = sendReason.trim();
    if (!selectedTemplate || !canSend || sendPending || reason.length < 8) return;
    setSendPending(true);
    setSendMessage("");
    setSendError("");
    try {
      const result = await adminMutation<unknown>(
        "/api/v1/admin/email-studio/test-send",
        token,
        { key: selectedTemplate.key, reason },
        {
          idempotencyKey: `email-studio-${crypto.randomUUID()}`,
        },
      );
      if (!isRecord(result) || result.status !== "queued" || typeof result.message !== "string") {
        throw new AdminApiError("The API returned an invalid test-send response.", 502);
      }
      setSendMessage(result.message);
    } catch (error) {
      setSendError(messageFor(error));
    } finally {
      setSendPending(false);
    }
  }

  return (
    <section className="email-studio" aria-labelledby="email-studio-title">
      <header className="email-studio__intro">
        <div>
          <div className="email-studio__eyebrow"><Mail size={15} aria-hidden="true" /> Communications</div>
          <h1 id="email-studio-title">Email Studio</h1>
          <p>Review each event’s individual design, inspect the rendered message, and test eligible templates.</p>
        </div>
        <div className="email-studio__catalog-stamp">
          <strong>{catalog?.templates.length ?? "—"}</strong>
          <span>canonical templates</span>
          {catalog && <small>Specification {catalog.version}</small>}
        </div>
      </header>

      <div className="email-studio__assurance" role="note">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          Both dashboards use this one catalog. Secure authentication links and codes remain in their dedicated flows;
          billing emails stay gated until billing is available.
        </p>
      </div>

      {catalogState === "loading" && <div className="email-studio__state" role="status">Loading the canonical email catalog…</div>}
      {catalogState === "error" && (
        <div className="email-studio__state email-studio__state--error" role="alert">
          <strong>Catalog unavailable</strong>
          <p>{catalogError}</p>
        </div>
      )}

      {catalogState === "ready" && catalog && (
        <div className="email-studio__workspace">
          <aside className="email-studio__catalog-panel" aria-label="Email catalog">
            <label className="email-studio__search">
              <Search size={16} aria-hidden="true" />
              <span className="visually-hidden">Search emails</span>
              <input
                type="search"
                value={query}
                onChange={(event) => { setQuery(event.currentTarget.value); setListPage(0); }}
                placeholder="Search emails"
              />
            </label>
            <label className="email-studio__filter">
              <span>Category</span>
              <select value={category} onChange={(event) => { setCategory(event.currentTarget.value); setListPage(0); }}>
                <option value="all">All categories</option>
                {categories.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
              </select>
            </label>
            <div className="email-studio__list-summary">
              <span>{filteredTemplates.length} emails</span>
              <span>Page {listPage + 1} of {pageCount}</span>
            </div>
            <div className="email-studio__template-list">
              {visibleTemplates.map((template) => (
                <button
                  type="button"
                  className={`email-studio__template${selectedTemplate?.key === template.key ? " is-selected" : ""}`}
                  key={template.key}
                  aria-pressed={selectedTemplate?.key === template.key}
                  onClick={() => setSelectedKey(template.key)}
                >
                  <span className="email-studio__template-copy">
                    <strong>{template.title}</strong>
                    <small>{template.category.replaceAll("_", " ")}</small>
                  </span>
                  <TemplateAvailability template={template} />
                </button>
              ))}
              {visibleTemplates.length === 0 && <p className="email-studio__empty">No emails match these filters.</p>}
            </div>
            <div className="email-studio__pagination">
              <button type="button" aria-label="Previous email results" disabled={listPage === 0} onClick={() => setListPage((page) => page - 1)}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Next email results" disabled={listPage + 1 >= pageCount} onClick={() => setListPage((page) => page + 1)}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </aside>

          {selectedTemplate ? (
            <article className="email-studio__detail">
              <header className="email-studio__detail-header">
                <div>
                  <div className="email-studio__detail-kicker">{selectedTemplate.category.replaceAll("_", " ")}</div>
                  <h2>{selectedTemplate.title}</h2>
                  <p>{selectedTemplate.audience} · {selectedTemplate.schedule}</p>
                  <div className="email-studio__design-meta" aria-label="Email design">
                    <span>{selectedTemplate.design.code}</span>
                    <strong>{selectedTemplate.design.label}</strong>
                    <small>{selectedTemplate.design.palette_label} palette</small>
                  </div>
                </div>
                <button type="button" className="email-studio__send" disabled={!canSend || sendPending} onClick={() => void handleTestSend()}>
                  {sendPending ? "Queueing…" : <><Mail size={16} aria-hidden="true" /> Send test email</>}
                </button>
              </header>

              {selectedTemplate.can_test_send && (
                <div className="email-studio__reason">
                  <label htmlFor="email-test-send-reason">Reason for test send (required)</label>
                  <textarea
                    id="email-test-send-reason"
                    value={sendReason}
                    onChange={(event) => setSendReason(event.currentTarget.value)}
                    maxLength={512}
                    minLength={8}
                    rows={2}
                    aria-describedby="email-test-send-reason-hint"
                  />
                  <p id="email-test-send-reason-hint">
                    Enter at least 8 characters. The reason is stored in the administrative audit history.
                  </p>
                </div>
              )}

              {selectedTemplate.secure_existing_flow && (
                <div className="email-studio__notice" role="note">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>Its secure authentication or invitation flow owns this message. Private links and codes are not exposed here.</span>
                </div>
              )}
              {selectedTemplate.feature_gate && (
                <div className="email-studio__notice" role="note">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>Billing is not implemented yet, so this template is available for design preview only.</span>
                </div>
              )}
              {selectedTemplate.requires_opt_in && (
                <p className="email-studio__helper">Test sends still respect the recipient’s email preferences and opt-in.</p>
              )}
              {!catalog.recipient_verified && (
                <p className="email-studio__helper">Test sends are disabled because your administrator account has no verified email address.</p>
              )}

              <div className="email-studio__subject">
                <span>Subject</span>
                <strong>{preview?.subject ?? selectedTemplate.subject}</strong>
              </div>
              <div className="email-studio__preview-toolbar">
                <div className="email-studio__preview-modes" role="tablist" aria-label="Email preview format">
                  <button type="button" role="tab" aria-selected={previewMode === "desktop"} onClick={() => setPreviewMode("desktop")}><Monitor size={15} aria-hidden="true" /> Desktop</button>
                  <button type="button" role="tab" aria-selected={previewMode === "mobile"} onClick={() => setPreviewMode("mobile")}><Smartphone size={15} aria-hidden="true" /> Mobile</button>
                  <button type="button" role="tab" aria-selected={previewMode === "text"} onClick={() => setPreviewMode("text")}><Eye size={15} aria-hidden="true" /> Plain text</button>
                </div>
                <span className="email-studio__locked"><Check size={14} aria-hidden="true" /> Centrally managed</span>
              </div>
              <div className={`email-studio__preview email-studio__preview--${previewMode}`}>
                {previewState === "loading" && <div className="email-studio__state" role="status">Rendering preview…</div>}
                {previewState === "error" && <div className="email-studio__state email-studio__state--error" role="alert">{previewError}</div>}
                {previewState === "ready" && previewMode === "text" && preview && <pre className="email-studio__plain-text">{preview.text}</pre>}
                {previewState === "ready" && previewMode !== "text" && preview && (
                  <iframe className="email-studio__frame" title={`${selectedTemplate.title} email preview`} sandbox="" srcDoc={previewDocument} />
                )}
                {previewState === "ready" && !preview && selectedTemplate.secure_existing_flow && (
                  <div className="email-studio__protected-preview">
                    <ShieldCheck size={28} aria-hidden="true" />
                    <strong>Secure flow preview is intentionally unavailable</strong>
                    <span>The dedicated authentication or invitation journey supplies the one-time link or code.</span>
                  </div>
                )}
              </div>
            </article>
          ) : (
            <div className="email-studio__detail email-studio__state">Choose an email to inspect its design.</div>
          )}
        </div>
      )}
    </section>
  );
}
