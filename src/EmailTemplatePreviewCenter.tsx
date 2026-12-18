import { inertEmailPreview } from "./adminNavigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleCheck,
  CircleX,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Mail,
  Monitor,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  AdminApiError,
  emailTemplatePreviewPath,
  getEmailTemplatePreview,
  getEmailTemplatePreviewCatalog,
} from "./api";
import "./email-studio.css";
import "./email-template-preview-center.css";

type RequestState = "loading" | "ready" | "error";
type PreviewMode = "desktop" | "mobile" | "text";
type TemplateVariable = { key: string; label: string; source: string };

type PreviewTemplate = {
  key: string;
  title: string;
  category: string;
  category_label: string;
  audience: string;
  schedule: string;
  subject: string;
  subject_template: string;
  secure_flow: boolean;
  feature_gate: string | null;
  feature_status: string;
  requires_opt_in: boolean;
  required_variables: TemplateVariable[];
  optional_variables: TemplateVariable[];
  preview_url: string;
  html_status: "passed" | "failed";
  text_status: "passed" | "failed";
  preview_status: "passed" | "failed";
  validation_status: "passed" | "failed";
  render_error: string | null;
};

type PreviewCatalog = {
  version: string;
  total_registered: number;
  total_successfully_rendered: number;
  total_rendering_errors: number;
  category_breakdown: Record<string, number>;
  templates: PreviewTemplate[];
};

type RenderedPreview = {
  metadata: PreviewTemplate & {
    sender_event: string;
    cta: string;
    security_requirements: string[];
    important_notes: string[];
    design: Record<string, unknown>;
  };
  subject: string;
  html: string;
  text: string;
  sample_values: {
    recipient_name: string;
    recipient_email: string;
    event_reference: string;
    action_url: string;
    details: Record<string, string>;
    template_variables: Record<string, string>;
  };
  links: Array<{ label: string; url: string; safe: boolean }>;
  validation: {
    passed: boolean;
    subject_status: "passed" | "failed";
    html_status: "passed" | "failed";
    text_status: "passed" | "failed";
    missing_variables: string[];
    unresolved_placeholders: string[];
    unsafe_links: string[];
    errors: string[];
  };
  catalog_version: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseVariableList(value: unknown): TemplateVariable[] {
  if (!Array.isArray(value)) throw new AdminApiError("The email catalog variable list is invalid.", 502);
  return value.map((item) => {
    if (
      !isRecord(item)
      || typeof item.key !== "string"
      || typeof item.label !== "string"
      || typeof item.source !== "string"
    ) {
      throw new AdminApiError("The email catalog variable list is incomplete.", 502);
    }
    return { key: item.key, label: item.label, source: item.source };
  });
}

function parseTemplate(value: unknown): PreviewTemplate {
  if (
    !isRecord(value)
    || typeof value.key !== "string"
    || typeof value.title !== "string"
    || typeof value.category !== "string"
    || typeof value.category_label !== "string"
    || typeof value.audience !== "string"
    || typeof value.schedule !== "string"
    || typeof value.subject !== "string"
    || typeof value.subject_template !== "string"
    || typeof value.secure_flow !== "boolean"
    || (value.feature_gate !== null && typeof value.feature_gate !== "string")
    || typeof value.feature_status !== "string"
    || typeof value.requires_opt_in !== "boolean"
    || typeof value.preview_url !== "string"
    || !["passed", "failed"].includes(String(value.html_status))
    || !["passed", "failed"].includes(String(value.text_status))
    || !["passed", "failed"].includes(String(value.preview_status))
    || !["passed", "failed"].includes(String(value.validation_status))
    || (value.render_error !== null && typeof value.render_error !== "string")
  ) {
    throw new AdminApiError("The API returned an invalid email template.", 502);
  }
  const key = value.key;
  if (value.preview_url !== emailTemplatePreviewPath(key)) {
    throw new AdminApiError("The API returned an invalid preview URL.", 502);
  }
  return {
    key,
    title: value.title,
    category: value.category,
    category_label: value.category_label,
    audience: value.audience,
    schedule: value.schedule,
    subject: value.subject,
    subject_template: value.subject_template,
    secure_flow: value.secure_flow,
    feature_gate: value.feature_gate,
    feature_status: value.feature_status,
    requires_opt_in: value.requires_opt_in,
    required_variables: parseVariableList(value.required_variables),
    optional_variables: parseVariableList(value.optional_variables),
    preview_url: value.preview_url,
    html_status: value.html_status as "passed" | "failed",
    text_status: value.text_status as "passed" | "failed",
    preview_status: value.preview_status as "passed" | "failed",
    validation_status: value.validation_status as "passed" | "failed",
    render_error: value.render_error,
  };
}

function parseCatalog(value: unknown): PreviewCatalog {
  if (
    !isRecord(value)
    || typeof value.version !== "string"
    || typeof value.total_registered !== "number"
    || typeof value.total_successfully_rendered !== "number"
    || typeof value.total_rendering_errors !== "number"
    || !isRecord(value.category_breakdown)
    || !Array.isArray(value.templates)
  ) {
    throw new AdminApiError("The API returned an invalid email preview catalog.", 502);
  }
  const templates = value.templates.map(parseTemplate);
  const categoryCounts = Object.values(value.category_breakdown);
  if (!categoryCounts.every(
    (count): count is number => typeof count === "number" && Number.isSafeInteger(count) && count >= 0,
  )) {
    throw new AdminApiError("The API returned an invalid category breakdown.", 502);
  }
  if (
    ![
      value.total_registered,
      value.total_successfully_rendered,
      value.total_rendering_errors,
    ].every((count) => Number.isSafeInteger(count) && count >= 0)
    || templates.length !== value.total_registered
    || value.total_successfully_rendered + value.total_rendering_errors !== value.total_registered
    || new Set(templates.map((template) => template.key)).size !== templates.length
    || categoryCounts.reduce((total, count) => total + count, 0) !== value.total_registered
  ) {
    throw new AdminApiError("The API returned an incomplete email preview catalog.", 502);
  }
  return {
    version: value.version,
    total_registered: value.total_registered,
    total_successfully_rendered: value.total_successfully_rendered,
    total_rendering_errors: value.total_rendering_errors,
    category_breakdown: value.category_breakdown as Record<string, number>,
    templates,
  };
}

function parsePreview(value: unknown): RenderedPreview {
  if (
    !isRecord(value)
    || !isRecord(value.metadata)
    || typeof value.subject !== "string"
    || typeof value.html !== "string"
    || typeof value.text !== "string"
    || !isRecord(value.sample_values)
    || !Array.isArray(value.links)
    || !isRecord(value.validation)
    || typeof value.catalog_version !== "string"
  ) {
    throw new AdminApiError("The API returned an invalid rendered email preview.", 502);
  }
  const sampleValues = value.sample_values;
  const validation = value.validation;
  if (
    typeof sampleValues.recipient_name !== "string"
    || typeof sampleValues.recipient_email !== "string"
    || typeof sampleValues.event_reference !== "string"
    || typeof sampleValues.action_url !== "string"
    || !isRecord(sampleValues.details)
    || !isRecord(sampleValues.template_variables)
    || typeof validation.passed !== "boolean"
    || !Array.isArray(validation.errors)
    || !Array.isArray(validation.missing_variables)
    || !Array.isArray(validation.unresolved_placeholders)
    || !Array.isArray(validation.unsafe_links)
  ) {
    throw new AdminApiError("The API returned incomplete preview validation data.", 502);
  }
  const metadata = parseTemplate({
    ...value.metadata,
    subject: value.subject,
    html_status: validation.html_status,
    text_status: validation.text_status,
    preview_status: validation.passed ? "passed" : "failed",
    validation_status: validation.passed ? "passed" : "failed",
    render_error: validation.errors.length ? validation.errors.join("; ") : null,
  });
  const links = value.links.map((item) => {
    if (
      !isRecord(item)
      || typeof item.label !== "string"
      || typeof item.url !== "string"
      || typeof item.safe !== "boolean"
    ) {
      throw new AdminApiError("The API returned invalid email links.", 502);
    }
    return { label: item.label, url: item.url, safe: item.safe };
  });
  const parseStringMap = (source: Record<string, unknown>): Record<string, string> => {
    if (!Object.values(source).every((item) => typeof item === "string")) {
      throw new AdminApiError("The API returned invalid synthetic sample values.", 502);
    }
    return source as Record<string, string>;
  };
  const errors = validation.errors;
  if (
    typeof validation.subject_status !== "string"
    || typeof validation.html_status !== "string"
    || typeof validation.text_status !== "string"
    || !["passed", "failed"].includes(validation.subject_status)
    || !["passed", "failed"].includes(validation.html_status)
    || !["passed", "failed"].includes(validation.text_status)
    || ![...validation.missing_variables, ...validation.unresolved_placeholders, ...validation.unsafe_links, ...errors]
      .every((item) => typeof item === "string")
  ) {
    throw new AdminApiError("The API returned invalid preview validation results.", 502);
  }
  return {
    metadata: {
      ...metadata,
      sender_event: typeof value.metadata.sender_event === "string" ? value.metadata.sender_event : "",
      cta: typeof value.metadata.cta === "string" ? value.metadata.cta : "",
      security_requirements: Array.isArray(value.metadata.security_requirements)
        ? value.metadata.security_requirements.filter((item): item is string => typeof item === "string")
        : [],
      important_notes: Array.isArray(value.metadata.important_notes)
        ? value.metadata.important_notes.filter((item): item is string => typeof item === "string")
        : [],
      design: isRecord(value.metadata.design) ? value.metadata.design : {},
    },
    subject: value.subject,
    html: value.html,
    text: value.text,
    sample_values: {
      recipient_name: sampleValues.recipient_name,
      recipient_email: sampleValues.recipient_email,
      event_reference: sampleValues.event_reference,
      action_url: sampleValues.action_url,
      details: parseStringMap(sampleValues.details),
      template_variables: parseStringMap(sampleValues.template_variables),
    },
    links,
    validation: {
      passed: validation.passed,
      subject_status: validation.subject_status as "passed" | "failed",
      html_status: validation.html_status as "passed" | "failed",
      text_status: validation.text_status as "passed" | "failed",
      missing_variables: validation.missing_variables as string[],
      unresolved_placeholders: validation.unresolved_placeholders as string[],
      unsafe_links: validation.unsafe_links as string[],
      errors: errors as string[],
    },
    catalog_version: value.catalog_version,
  };
}

function messageFor(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 401) {
    return "Your administrator session has expired. Sign in again to continue.";
  }
  if (error instanceof AdminApiError && error.status === 403) {
    return "Your account cannot access the email template preview center.";
  }
  if (error instanceof AdminApiError && error.status === 404) {
    return "This email template does not exist in the registered catalog.";
  }
  if (error instanceof AdminApiError && error.status === 0) {
    return "The PesaGuard API is unreachable. No sample data is being shown.";
  }
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function renderStatus(status: "passed" | "failed", label: string) {
  const PassedIcon = status === "passed" ? CircleCheck : CircleX;
  return (
    <span className={`email-preview__status email-preview__status--${status}`}>
      <PassedIcon size={14} aria-hidden="true" />
      {label}: {status === "passed" ? "passed" : "failed"}
    </span>
  );
}

function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.append(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  if (!copied) throw new Error("Copy is unavailable in this browser.");
}

interface EmailTemplatePreviewCenterProps {
  refreshKey: number;
  token: string;
  isDevelopmentPreview: boolean;
  selectedKey: string;
  onOpenPreview: (key: string) => void;
  onReturnToGallery: () => void;
}

export function EmailTemplatePreviewCenter({
  refreshKey,
  token,
  isDevelopmentPreview,
  selectedKey,
  onOpenPreview,
  onReturnToGallery,
}: EmailTemplatePreviewCenterProps) {
  const [catalog, setCatalog] = useState<PreviewCatalog | null>(null);
  const [catalogState, setCatalogState] = useState<RequestState>(
    isDevelopmentPreview ? "error" : "loading",
  );
  const [catalogError, setCatalogError] = useState(
    isDevelopmentPreview
      ? "Email previews require a real platform administrator session."
      : "",
  );
  const [preview, setPreview] = useState<RenderedPreview | null>(null);
  const previewDocument = useMemo(() => preview ? inertEmailPreview(preview.html) : "", [preview]);
  const [previewState, setPreviewState] = useState<RequestState>("loading");
  const [previewError, setPreviewError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [audience, setAudience] = useState("all");
  const [featureGate, setFeatureGate] = useState("all");
  const [sortBy, setSortBy] = useState<"name" | "category">("name");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [catalogRefreshVersion, setCatalogRefreshVersion] = useState(0);
  const [feedback, setFeedback] = useState("");
  const iframe = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (isDevelopmentPreview) return;
    const controller = new AbortController();
    setCatalogState("loading");
    void getEmailTemplatePreviewCatalog(token, controller.signal)
      .then(parseCatalog)
      .then((result) => {
        setCatalog(result);
        setCatalogState("ready");
        setCatalogError("");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogState("error");
        setCatalogError(messageFor(error));
      });
    return () => controller.abort();
  }, [catalogRefreshVersion, isDevelopmentPreview, token, refreshKey]);

  const categories = useMemo(
    () => [...new Set(catalog?.templates.map((template) => template.category_label) ?? [])].sort(),
    [catalog],
  );
  const audiences = useMemo(
    () => [...new Set(catalog?.templates.map((template) => template.audience) ?? [])].sort(),
    [catalog],
  );
  const filteredTemplates = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return (catalog?.templates ?? [])
      .filter((template) => (
        (category === "all" || template.category_label === category)
        && (audience === "all" || template.audience === audience)
        && (featureGate === "all"
          || (featureGate === "conditional" ? template.feature_gate !== null : template.feature_gate === null))
        && (!normalizedQuery
          || template.title.toLowerCase().includes(normalizedQuery)
          || template.key.toLowerCase().includes(normalizedQuery)
          || template.audience.toLowerCase().includes(normalizedQuery)
          || template.subject.toLowerCase().includes(normalizedQuery))
      ))
      .sort((left, right) => (
        sortBy === "name"
          ? left.title.localeCompare(right.title)
          : left.category_label.localeCompare(right.category_label) || left.title.localeCompare(right.title)
      ));
  }, [audience, catalog, category, featureGate, query, sortBy]);

  const selectedTemplate = catalog?.templates.find((template) => template.key === selectedKey) ?? null;

  useEffect(() => {
    setFeedback("");
    if (!selectedKey || isDevelopmentPreview) {
      setPreview(null);
      setPreviewState("ready");
      setPreviewError("");
      return;
    }
    const controller = new AbortController();
    setPreview(null);
    setPreviewState("loading");
    setPreviewError("");
    void getEmailTemplatePreview(selectedKey, token, controller.signal)
      .then(parsePreview)
      .then((result) => {
        setPreview(result);
        setPreviewState("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPreviewState("error");
        setPreviewError(messageFor(error));
      });
    return () => controller.abort();
  }, [isDevelopmentPreview, refreshVersion, selectedKey, token, refreshKey]);

  function onTemplateLinkClick(event: React.MouseEvent<HTMLAnchorElement>, key: string): void {
    if (
      event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) return;
    event.preventDefault();
    onOpenPreview(key);
  }

  async function handleCopyPreviewUrl(): Promise<void> {
    if (!selectedTemplate) return;
    try {
      await copyText(new URL(selectedTemplate.preview_url, window.location.origin).toString());
      setFeedback("Preview URL copied.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "The preview URL could not be copied.");
    }
  }

  function handlePrint(): void {
    const printWindow = iframe.current?.contentWindow;
    if (!printWindow) {
      setFeedback("The email preview is not ready to print.");
      return;
    }
    printWindow.focus();
    printWindow.print();
  }

  function handleOpenNewTab(): void {
    if (!selectedTemplate) return;
    window.open(selectedTemplate.preview_url, "_blank", "noopener,noreferrer");
  }

  function resizeEmailFrame(): void {
    const frame = iframe.current;
    const contentHeight = frame?.contentDocument?.documentElement.scrollHeight;
    if (frame && contentHeight) {
      frame.style.height = `${Math.max(640, Math.min(contentHeight, 5000))}px`;
    }
  }

  return (
    <section className="email-studio email-preview" aria-labelledby="email-preview-title">
      <header className="email-studio__intro">
        <div>
          <div className="email-studio__eyebrow"><Mail size={15} aria-hidden="true" /> Communications</div>
          <h1 id="email-preview-title">Email template previews</h1>
          <p>Inspect every registered email using synthetic data and the production rendering system. Previewing never sends or queues an email.</p>
        </div>
        <div className="email-studio__catalog-stamp">
          <strong>{catalog?.total_registered ?? "—"}</strong>
          <span>registered templates</span>
          {catalog && <small>Catalog specification {catalog.version}</small>}
        </div>
      </header>

      <div className="email-studio__assurance" role="note">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>All values are synthetic. Secure-flow templates use non-routable example links; feature-gated templates remain available for preview. This page has no email delivery or notification-queue action.</p>
      </div>

      {catalogState === "loading" && <div className="email-studio__state" role="status">Loading and validating the registered email catalog…</div>}
      {catalogState === "error" && (
        <div className="email-studio__state email-studio__state--error" role="alert">
          <strong>Email preview catalog unavailable</strong>
          <p>{catalogError}</p>
          {!isDevelopmentPreview && (
            <button type="button" className="email-preview__button" onClick={() => setCatalogRefreshVersion((value) => value + 1)}>
              <RefreshCw size={15} aria-hidden="true" /> Retry
            </button>
          )}
        </div>
      )}

      {catalogState === "ready" && catalog && (
        <>
          <div className="email-preview__metrics" aria-label="Email catalog rendering totals">
            <div><strong>{catalog.total_registered}</strong><span>Registered</span></div>
            <div><strong>{catalog.total_successfully_rendered}</strong><span>Rendered</span></div>
            <div className={catalog.total_rendering_errors ? "is-error" : ""}>
              <strong>{catalog.total_rendering_errors}</strong><span>Rendering errors</span>
            </div>
          </div>

          <div className="email-studio__workspace email-preview__workspace">
            <aside className="email-studio__catalog-panel" aria-label="Registered email templates">
              <label className="email-studio__search">
                <Search size={16} aria-hidden="true" />
                <span className="visually-hidden">Search email templates</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  placeholder="Search name, key, audience or subject"
                />
              </label>
              <label className="email-studio__filter">
                <span>Category</span>
                <select value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
                  <option value="all">All categories</option>
                  {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="email-studio__filter">
                <span>Recipient audience</span>
                <select value={audience} onChange={(event) => setAudience(event.currentTarget.value)}>
                  <option value="all">All audiences</option>
                  {audiences.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="email-studio__filter">
                <span>Feature gate</span>
                <select value={featureGate} onChange={(event) => setFeatureGate(event.currentTarget.value)}>
                  <option value="all">All templates</option>
                  <option value="conditional">Conditional features</option>
                  <option value="ungated">No feature gate</option>
                </select>
              </label>
              <label className="email-studio__filter">
                <span>Sort by</span>
                <select value={sortBy} onChange={(event) => setSortBy(event.currentTarget.value as "name" | "category")}>
                  <option value="name">Name</option>
                  <option value="category">Category</option>
                </select>
              </label>

              <div className="email-studio__list-summary">
                <span>{filteredTemplates.length} of {catalog.total_registered} templates</span>
                <button
                  type="button"
                  className="email-preview__icon-button"
                  aria-label="Refresh catalog and rendering validation"
                  onClick={() => setCatalogRefreshVersion((value) => value + 1)}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                </button>
              </div>
              <div className="email-studio__template-list email-preview__template-list">
                {filteredTemplates.map((template) => (
                  <a
                    className={`email-studio__template email-preview__template${selectedKey === template.key ? " is-selected" : ""}`}
                    key={template.key}
                    href={template.preview_url}
                    aria-current={selectedKey === template.key ? "page" : undefined}
                    onClick={(event) => onTemplateLinkClick(event, template.key)}
                  >
                    <span className="email-studio__template-copy">
                      <strong>{template.title}</strong>
                      <small>{template.key}</small>
                      <small>{template.category_label} · {template.audience}</small>
                      <small className="email-preview__subject-snippet">{template.subject}</small>
                    </span>
                    <span className={`email-preview__row-status email-preview__row-status--${template.preview_status}`}>
                      {template.preview_status === "passed" ? <Check size={13} aria-hidden="true" /> : <CircleAlert size={13} aria-hidden="true" />}
                      {template.preview_status}
                    </span>
                  </a>
                ))}
                {filteredTemplates.length === 0 && <p className="email-studio__empty">No registered templates match these filters.</p>}
              </div>
            </aside>

            {selectedKey ? (
              <article className="email-studio__detail email-preview__detail">
                {previewState === "loading" && <div className="email-studio__state" role="status">Rendering the selected email…</div>}
                {previewState === "error" && (
                  <div className="email-studio__state email-studio__state--error" role="alert">
                    <strong>{selectedTemplate ? "Preview rendering failed" : "Template not found"}</strong>
                    <p>{previewError}</p>
                    <button type="button" className="email-preview__button" onClick={onReturnToGallery}>
                      <ArrowLeft size={15} aria-hidden="true" /> Return to gallery
                    </button>
                  </div>
                )}
                {previewState === "ready" && preview && (
                  <>
                    <header className="email-studio__detail-header email-preview__detail-header">
                      <div>
                        <div className="email-studio__detail-kicker">{preview.metadata.category_label}</div>
                        <h2>{preview.metadata.title}</h2>
                        <p>{preview.metadata.audience} · {preview.metadata.schedule}</p>
                        <code className="email-preview__key">{preview.metadata.key}</code>
                      </div>
                      <button type="button" className="email-preview__button" onClick={onReturnToGallery}>
                        <ArrowLeft size={15} aria-hidden="true" /> Return to gallery
                      </button>
                    </header>

                    <div className="email-preview__actions" aria-label="Preview actions">
                      <button type="button" className="email-preview__button" onClick={() => void handleCopyPreviewUrl()}>
                        <Copy size={15} aria-hidden="true" /> Copy preview URL
                      </button>
                      <button type="button" className="email-preview__button" onClick={handleOpenNewTab}>
                        <ExternalLink size={15} aria-hidden="true" /> Open in new tab
                      </button>
                      <button type="button" className="email-preview__button" onClick={() => setRefreshVersion((value) => value + 1)}>
                        <RefreshCw size={15} aria-hidden="true" /> Refresh preview
                      </button>
                      <button type="button" className="email-preview__button" onClick={handlePrint}>
                        <Printer size={15} aria-hidden="true" /> Print
                      </button>
                      <button
                        type="button"
                        className="email-preview__button"
                        onClick={() => downloadText(`${preview.metadata.key}-preview.html`, preview.html, "text/html;charset=utf-8")}
                      >
                        <Download size={15} aria-hidden="true" /> Download HTML
                      </button>
                      <button
                        type="button"
                        className="email-preview__button"
                        onClick={() => downloadText(`${preview.metadata.key}-preview.txt`, preview.text, "text/plain;charset=utf-8")}
                      >
                        <Download size={15} aria-hidden="true" /> Download text
                      </button>
                    </div>
                    {feedback && <p className="email-studio__feedback email-preview__feedback" role="status">{feedback}</p>}

                    <div className="email-studio__subject email-preview__subject">
                      <span>Rendered subject</span>
                      <strong>{preview.subject}</strong>
                    </div>
                    <div className="email-preview__status-row" aria-label="Rendering and validation status">
                      {renderStatus(preview.validation.subject_status, "Subject")}
                      {renderStatus(preview.validation.html_status, "HTML")}
                      {renderStatus(preview.validation.text_status, "Plain text")}
                      {preview.validation.passed
                        ? <span className="email-preview__status email-preview__status--passed"><CircleCheck size={14} aria-hidden="true" /> Validation passed</span>
                        : <span className="email-preview__status email-preview__status--failed"><CircleX size={14} aria-hidden="true" /> Validation failed</span>}
                    </div>

                    <div className="email-studio__preview-toolbar">
                      <div className="email-studio__preview-modes" role="tablist" aria-label="Email preview viewport and format">
                        <button type="button" role="tab" aria-selected={previewMode === "desktop"} onClick={() => setPreviewMode("desktop")}><Monitor size={15} aria-hidden="true" /> Desktop</button>
                        <button type="button" role="tab" aria-selected={previewMode === "mobile"} onClick={() => setPreviewMode("mobile")}><Smartphone size={15} aria-hidden="true" /> Mobile</button>
                        <button type="button" role="tab" aria-selected={previewMode === "text"} onClick={() => setPreviewMode("text")}><FileText size={15} aria-hidden="true" /> Plain text</button>
                      </div>
                      <span className="email-studio__locked"><ShieldCheck size={14} aria-hidden="true" /> Synthetic preview only</span>
                    </div>
                    <div className={`email-studio__preview email-studio__preview--${previewMode}`}>
                      {previewMode === "text" ? (
                        <pre className="email-studio__plain-text">{preview.text}</pre>
                      ) : (
                        <iframe
                          ref={iframe}
                          className="email-studio__frame"
                          title={`${preview.metadata.title} rendered email`}
                          sandbox="allow-same-origin"
                          srcDoc={previewDocument}
                          onLoad={resizeEmailFrame}
                        />
                      )}
                    </div>

                    <div className="email-preview__inspection">
                      <section>
                        <h3><Code2 size={16} aria-hidden="true" /> Template metadata</h3>
                        <dl>
                          <div><dt>Category</dt><dd>{preview.metadata.category_label}</dd></div>
                          <div><dt>Recipient audience</dt><dd>{preview.metadata.audience}</dd></div>
                          <div><dt>Template key</dt><dd><code>{preview.metadata.key}</code></dd></div>
                          <div><dt>Feature status</dt><dd>{preview.metadata.feature_status}</dd></div>
                          <div><dt>Secure flow</dt><dd>{preview.metadata.secure_flow ? "Yes — placeholder values only" : "No"}</dd></div>
                          <div><dt>Sender event</dt><dd>{preview.metadata.sender_event}</dd></div>
                          <div><dt>Primary CTA</dt><dd>{preview.metadata.cta}</dd></div>
                        </dl>
                      </section>
                      <section>
                        <h3><ShieldCheck size={16} aria-hidden="true" /> Required variables</h3>
                        {preview.metadata.required_variables.length
                          ? <ul>{preview.metadata.required_variables.map((item) => <li key={`${item.source}:${item.key}`}><code>{item.key}</code><span>{item.label} · {item.source}</span></li>)}</ul>
                          : <p>No required template-specific variables.</p>}
                        <h3><Check size={16} aria-hidden="true" /> Optional variables</h3>
                        {preview.metadata.optional_variables.length
                          ? <ul>{preview.metadata.optional_variables.map((item) => <li key={`${item.source}:${item.key}`}><code>{item.key}</code><span>{item.label} · {item.source}</span></li>)}</ul>
                          : <p>No optional template-specific variables.</p>}
                      </section>
                      <section>
                        <h3><Link2 size={16} aria-hidden="true" /> CTA and footer links</h3>
                        {preview.links.length
                          ? <ul className="email-preview__link-list">{preview.links.map((link, index) => (
                            <li key={`${link.url}:${index}`}>
                              <span>{link.label || "Email link"}</span>
                              <code>{link.url}</code>
                              <small className={link.safe ? "is-safe" : "is-unsafe"}>{link.safe ? "Safe destination" : "Unsafe destination"}</small>
                            </li>
                          ))}</ul>
                          : <p>No links in this email.</p>}
                      </section>
                      <section>
                        <h3><FileText size={16} aria-hidden="true" /> Synthetic sample values</h3>
                        <dl>
                          <div><dt>Recipient</dt><dd>{preview.sample_values.recipient_name} · {preview.sample_values.recipient_email}</dd></div>
                          <div><dt>Reference</dt><dd><code>{preview.sample_values.event_reference}</code></dd></div>
                          <div><dt>Action URL</dt><dd><code>{preview.sample_values.action_url}</code></dd></div>
                          {Object.entries({
                            ...preview.sample_values.template_variables,
                            ...preview.sample_values.details,
                          }).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
                        </dl>
                      </section>
                      <section>
                        <h3><CircleAlert size={16} aria-hidden="true" /> Rendering validation</h3>
                        {preview.validation.errors.length
                          ? <ul className="email-preview__errors">{preview.validation.errors.map((error) => <li key={error}>{error}</li>)}</ul>
                          : <p>Subject, HTML, and text rendered; no missing variables, unresolved placeholders, or unsafe links were found.</p>}
                        {preview.validation.missing_variables.map((item) => <p className="email-preview__validation-issue" key={`missing:${item}`}>Missing variable: <code>{item}</code></p>)}
                        {preview.validation.unresolved_placeholders.map((item) => <p className="email-preview__validation-issue" key={`placeholder:${item}`}>Unresolved placeholder: <code>{item}</code></p>)}
                        {preview.validation.unsafe_links.map((item) => <p className="email-preview__validation-issue" key={`unsafe:${item}`}>Unsafe URL: <code>{item}</code></p>)}
                      </section>
                      {preview.metadata.security_requirements.length > 0 && (
                        <section>
                          <h3><ShieldCheck size={16} aria-hidden="true" /> Security requirements</h3>
                          <ul>{preview.metadata.security_requirements.map((item) => <li key={item}>{item}</li>)}</ul>
                        </section>
                      )}
                      {preview.metadata.important_notes.length > 0 && (
                        <section>
                          <h3><CircleAlert size={16} aria-hidden="true" /> Template notes</h3>
                          <ul>{preview.metadata.important_notes.map((item) => <li key={item}>{item}</li>)}</ul>
                        </section>
                      )}
                    </div>
                  </>
                )}
              </article>
            ) : (
              <article className="email-studio__detail email-preview__welcome">
                <Mail size={30} aria-hidden="true" />
                <h2>Choose an email template to inspect</h2>
                <p>Select any catalog entry to see its complete rendered HTML, plain text, metadata, sample values, and validation status.</p>
                <p>{Object.entries(catalog.category_breakdown).map(([label, count]) => `${label}: ${count}`).join(" · ")}</p>
              </article>
            )}
          </div>
        </>
      )}
    </section>
  );
}
