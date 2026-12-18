import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileCheck2,
  RefreshCw,
} from "lucide-react";
import AccessRequestDialog from "./AccessRequestDialog";
import { AdminApiError, adminDownload, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import { WorkspaceTabs } from "./OnboardingOperations";
import { useToast } from "./ToastNotifications";
import type { AdminPage } from "./types";

type AsyncState<T> =
  | { kind: "loading" }
  | { kind: "ready"; data: T }
  | { kind: "error"; message: string };

type PageResult<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

type EvidenceDocument = {
  id: string;
  tenant_id: string;
  organization_id: string;
  organization_name: string;
  uploaded_by_user_id: string;
  document_type: string;
  version: number;
  file_name: string;
  content_type: "application/pdf" | "image/jpeg" | "image/png";
  size_bytes: number;
  content_sha256: string;
  verification_status: string;
  rejection_reason: string | null;
  uploaded_at: string;
};

type VerificationEvidence = {
  id: string;
  document_type: string;
  file_name: string;
  version: number;
  verification_status: string;
  uploaded_at: string;
};

type VerificationRequest = {
  id: string;
  tenant_id: string;
  organization_id: string;
  submission_id: string;
  status: string;
  requirements: string[];
  customer_message: string;
  requested_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewer_user_id: string | null;
  application_reference: string;
  application_status: string;
  organization_name: string;
  onboarding_method: string;
  documents: VerificationEvidence[];
};

const pageSize = 25;
const allowedContentTypes = ["application/pdf", "image/jpeg", "image/png"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parsePage<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
): PageResult<T> {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || typeof value.total !== "number"
    || typeof value.limit !== "number"
    || typeof value.offset !== "number"
  ) {
    throw new Error("The review queue returned an invalid response.");
  }
  return {
    items: value.items.map(parseItem),
    total: value.total,
    limit: value.limit,
    offset: value.offset,
  };
}

function parseEvidenceDocument(value: unknown): EvidenceDocument {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || typeof value.tenant_id !== "string"
    || typeof value.organization_id !== "string"
    || typeof value.organization_name !== "string"
    || typeof value.uploaded_by_user_id !== "string"
    || typeof value.document_type !== "string"
    || typeof value.version !== "number"
    || typeof value.file_name !== "string"
    || !allowedContentTypes.includes(String(value.content_type))
    || typeof value.size_bytes !== "number"
    || typeof value.content_sha256 !== "string"
    || typeof value.verification_status !== "string"
    || (value.rejection_reason !== null && typeof value.rejection_reason !== "string")
    || typeof value.uploaded_at !== "string"
  ) {
    throw new Error("The evidence review queue returned an invalid document.");
  }
  return {
    id: value.id,
    tenant_id: value.tenant_id,
    organization_id: value.organization_id,
    organization_name: value.organization_name,
    uploaded_by_user_id: value.uploaded_by_user_id,
    document_type: value.document_type,
    version: value.version,
    file_name: value.file_name,
    content_type: value.content_type as EvidenceDocument["content_type"],
    size_bytes: value.size_bytes,
    content_sha256: value.content_sha256,
    verification_status: value.verification_status,
    rejection_reason: value.rejection_reason,
    uploaded_at: value.uploaded_at,
  };
}

function parseVerificationEvidence(value: unknown): VerificationEvidence {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || typeof value.document_type !== "string"
    || typeof value.file_name !== "string"
    || typeof value.version !== "number"
    || typeof value.verification_status !== "string"
    || typeof value.uploaded_at !== "string"
  ) {
    throw new Error("The verification request contains invalid evidence details.");
  }
  return {
    id: value.id,
    document_type: value.document_type,
    file_name: value.file_name,
    version: value.version,
    verification_status: value.verification_status,
    uploaded_at: value.uploaded_at,
  };
}

function parseVerificationRequest(value: unknown): VerificationRequest {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || typeof value.tenant_id !== "string"
    || typeof value.organization_id !== "string"
    || typeof value.submission_id !== "string"
    || typeof value.status !== "string"
    || !Array.isArray(value.requirements)
    || !value.requirements.every((item) => typeof item === "string")
    || typeof value.customer_message !== "string"
    || typeof value.requested_at !== "string"
    || (value.submitted_at !== null && typeof value.submitted_at !== "string")
    || (value.reviewed_at !== null && typeof value.reviewed_at !== "string")
    || (value.reviewer_user_id !== null && typeof value.reviewer_user_id !== "string")
    || typeof value.application_reference !== "string"
    || typeof value.application_status !== "string"
    || typeof value.organization_name !== "string"
    || typeof value.onboarding_method !== "string"
    || !Array.isArray(value.documents)
  ) {
    throw new Error("The verification request queue returned an invalid response.");
  }
  return {
    id: value.id,
    tenant_id: value.tenant_id,
    organization_id: value.organization_id,
    submission_id: value.submission_id,
    status: value.status,
    requirements: value.requirements,
    customer_message: value.customer_message,
    requested_at: value.requested_at,
    submitted_at: value.submitted_at,
    reviewed_at: value.reviewed_at,
    reviewer_user_id: value.reviewer_user_id,
    application_reference: value.application_reference,
    application_status: value.application_status,
    organization_name: value.organization_name,
    onboarding_method: value.onboarding_method,
    documents: value.documents.map(parseVerificationEvidence),
  };
}

function failureMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return "Your administrator session expired. Sign in again, then retry.";
    if (error.status === 403) return "Your account is not authorized to review onboarding evidence.";
    if (error.status === 0 || error.status >= 500) {
      return "The API could not confirm this action. Refresh the queue before retrying.";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function StatusBadge({ value }: { value: string }) {
  const status = value.toLowerCase();
  const tone = ["verified", "satisfied", "active", "completed"].includes(status)
    ? "good"
    : ["rejected", "reupload_required", "failed"].includes(status)
      ? "danger"
      : ["uploaded", "submitted", "under_review", "requested", "action_required"].includes(status)
        ? "warning"
        : "neutral";
  return <span className={`status-badge status-badge--${tone}`}>{formatStatus(value)}</span>;
}

function QueuePagination({
  offset,
  total,
  loading,
  onChange,
}: {
  offset: number;
  total: number;
  loading: boolean;
  onChange: (offset: number) => void;
}) {
  return (
    <div className="table-footer access-request-queue__pagination">
      <span>{total ? `${offset + 1}–${Math.min(offset + pageSize, total)} of ${total}` : "0 results"}</span>
      <div className="pagination">
        <button
          type="button"
          aria-label="Previous review page"
          disabled={offset <= 0 || loading}
          onClick={() => onChange(Math.max(0, offset - pageSize))}
        >
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Next review page"
          disabled={offset + pageSize >= total || loading}
          onClick={() => onChange(offset + pageSize)}
        >
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function DocumentReviewQueue({
  token,
  refreshKey,
}: {
  token: string;
  refreshKey: number;
}) {
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<AsyncState<PageResult<EvidenceDocument>>>({ kind: "loading" });
  const [selectedId, setSelectedId] = useState("");
  const [decision, setDecision] = useState("verify");
  const [reason, setReason] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewOpened, setPreviewOpened] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mutationKey = useRef<{ payload: string; key: string } | null>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const previewObject = useRef("");
  const queueHeading = useRef<HTMLHeadingElement>(null);
  const { notifyError, notifySuccess } = useToast();

  const query = useMemo(
    () => new URLSearchParams({ limit: String(pageSize), offset: String(offset) }).toString(),
    [offset],
  );

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/document-reviews?${query}`,
      token,
      controller.signal,
    ).then((value) => parsePage(value, parseEvidenceDocument))
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ kind: "ready", data });
        setSelectedId((current) => data.items.some((item) => item.id === current) ? current : "");
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResult({ kind: "error", message: failureMessage(failure) });
      });
    return () => controller.abort();
  }, [query, refreshKey, retry, token]);

  const items = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const previewScope = selected ? JSON.stringify([selected.organization_id, selected.id, selected.version, selected.content_sha256]) : "";

  useEffect(() => {
    setDecision("verify");
    setReason("");
    setPreviewUrl("");
    setPreviewOpened(false);
    setPreviewBusy(false);
    setError("");
    return () => {
      previewRequest.current?.abort();
      previewRequest.current = null;
      if (previewObject.current) URL.revokeObjectURL(previewObject.current);
      previewObject.current = "";
    };
  }, [previewScope]);

  const closeDetail = () => {
    setSelectedId("");
    const triggerId = `evidence-view-${selectedId}`;
    window.requestAnimationFrame(() => {
      (document.getElementById(triggerId) ?? queueHeading.current)?.focus({ preventScroll: true });
    });
  };

  const loadPreview = async () => {
    if (!selected) return;
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    if (previewObject.current) URL.revokeObjectURL(previewObject.current);
    previewObject.current = "";
    setPreviewUrl("");
    setPreviewOpened(false);
    setPreviewBusy(true);
    setError("");
    try {
      const file = await adminDownload(
        `/api/v1/auth/onboarding/admin/organizations/${encodeURIComponent(selected.organization_id)}/documents/${encodeURIComponent(selected.id)}/download`,
        token,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const mime = (value: string) => value.split(";", 1)[0].trim().toLowerCase();
      if (file.size !== selected.size_bytes || mime(file.type) !== mime(selected.content_type)) {
        throw new AdminApiError("The downloaded evidence did not match its stored format and size.", 409);
      }
      previewObject.current = URL.createObjectURL(file);
      setPreviewUrl(previewObject.current);
    } catch (failure) {
      if (!controller.signal.aborted) notifyError(failureMessage(failure));
    } finally {
      if (previewRequest.current === controller) {
        previewRequest.current = null;
        setPreviewBusy(false);
      }
    }
  };

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!selected || !decision || !reason.trim()) {
      setError("Choose a review decision and provide a reason.");
      return;
    }
    if (!previewOpened) {
      setError("Load and inspect the secure file preview before recording a decision.");
      return;
    }
    const payload = { decision, reason: reason.trim() };
    const fingerprint = JSON.stringify([selected.id, selected.version, payload]);
    if (!mutationKey.current || mutationKey.current.payload !== fingerprint) {
      mutationKey.current = { payload: fingerprint, key: crypto.randomUUID() };
    }
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/documents/${encodeURIComponent(selected.id)}/review`,
        token,
        payload,
        { idempotencyKey: mutationKey.current.key },
      );
      if (typeof response.status !== "string") {
        throw new Error("The document review response did not contain a current status.");
      }
      mutationKey.current = null;
      notifySuccess(`Document review recorded as ${formatStatus(response.status)}.`);
      setReason("");
      closeDetail();
      setRetry((current) => current + 1);
    } catch (failure) {
      notifyError(failureMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="access-request-queue__card" aria-label="Evidence review queue">
      <div className="access-request-queue__card-heading">
        <div>
          <p className="eyebrow">Evidence queue</p>
          <h2 ref={queueHeading} tabIndex={-1}>Submitted evidence</h2>
          <p>Open each document through the secure review endpoint before recording a decision.</p>
        </div>
        <div className="access-request-queue__filter-tools">
          <span className="access-request-queue__count" role="status">{result.kind === "ready" ? `${total.toLocaleString("en-KE")} ${total === 1 ? "document" : "documents"}` : result.kind === "loading" ? "Loading…" : "Unavailable"}</span>
          <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={() => setRetry((value) => value + 1)}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>
      {result.kind === "error" ? (
        <div className="access-request-queue__state">
          <p className="inline-error" role="alert">{result.message}</p>
          <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button>
        </div>
      ) : (
        <>
          {result.kind === "loading" && <p className="access-request-queue__state">Loading evidence…</p>}
          {result.kind === "ready" && items.length === 0 && <p className="access-request-queue__state">No current documents need review.</p>}
          {items.length > 0 && <>
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Evidence</span><span>Status</span><span>Uploaded</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Submitted evidence">
              {items.map((item) => (
                <li key={item.id} className="access-request-queue__row">
                  <div className="access-request-queue__organization"><strong>{item.organization_name}</strong><span>{item.file_name}</span></div>
                  <div className="access-request-queue__person"><strong>{formatStatus(item.document_type)}</strong><small>Version {item.version}</small></div>
                  <div className="access-request-queue__status"><StatusBadge value={item.verification_status} /></div>
                  <time dateTime={item.uploaded_at}>{formatTimestamp(item.uploaded_at)}</time>
                  <button id={`evidence-view-${item.id}`} type="button" className="button button--secondary access-request-queue__view"
                    aria-haspopup="dialog" aria-label={`View evidence ${item.file_name} for ${item.organization_name}`} onClick={() => setSelectedId(item.id)}>
                    <Eye size={16} aria-hidden="true" /> View
                  </button>
                </li>
              ))}
            </ul>
          </>}
          <QueuePagination offset={offset} total={total} loading={result.kind === "loading"} onChange={setOffset} />
        </>
      )}
      {selected && (
        <AccessRequestDialog title={selected.file_name} eyebrow="Submitted evidence" metadata={`${formatStatus(selected.document_type)} · Version ${selected.version} · ${selected.organization_name}`} closeLabel="Close evidence details" onClose={closeDetail}>
          <div className="access-request-detail">
            <div className="access-request-detail__tab-panel">
              <StatusBadge value={selected.verification_status} />
            <dl className="onboarding-contact-grid">
              <div><dt>Organization ID</dt><dd>{selected.organization_id}</dd></div>
              <div><dt>Uploaded</dt><dd>{formatTimestamp(selected.uploaded_at)}</dd></div>
              <div><dt>Size</dt><dd>{(selected.size_bytes / 1024).toFixed(0)} KB</dd></div>
              <div><dt>SHA-256</dt><dd>{selected.content_sha256}</dd></div>
            </dl>
            <section className="onboarding-subsection">
              <h3>Secure file review</h3>
              <p className="onboarding-help">The file is fetched only after you request it. Its integrity is checked by the API and its response is not publicly cached.</p>
              <button type="button" className="button button--secondary" disabled={previewBusy} onClick={() => void loadPreview()}>
                <FileCheck2 size={15} aria-hidden="true" /> {previewBusy ? "Loading secure preview…" : "Load secure preview"}
              </button>
              {previewUrl && (
                <div className="evidence-preview" aria-live="polite">
                  {selected.content_type === "application/pdf" ? (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setPreviewOpened(true)}
                    >
                      Open PDF preview in a new tab
                    </a>
                  ) : (
                    <img
                      src={previewUrl}
                      alt={`Preview of ${selected.file_name}`}
                      onLoad={() => setPreviewOpened(true)}
                      onError={() => {
                        setPreviewOpened(false);
                        notifyError("The image preview could not be displayed; no review decision was saved.");
                      }}
                    />
                  )}
                </div>
              )}
              {selected.rejection_reason && <p className="onboarding-warning onboarding-warning--plain">{selected.rejection_reason}</p>}
            </section>
            {selected.verification_status === "REUPLOAD_REQUIRED" ? (
              <p className="onboarding-warning onboarding-warning--plain">
                <AlertTriangle size={17} aria-hidden="true" />
                Waiting for the applicant to upload a replacement. This version cannot be approved.
              </p>
            ) : (
              <section className="onboarding-subsection">
                <h3>Document decision</h3>
                <form className="onboarding-action-form" onSubmit={(event) => void submitReview(event)}>
                  <label>
                    <span>Decision</span>
                    <select value={decision} onChange={(event) => setDecision(event.target.value)}>
                      <option value="verify">Verify document</option>
                      <option value="request_reupload">Request a replacement</option>
                    </select>
                  </label>
                  <label>
                    <span>Reason shown to the applicant (required)</span>
                    <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} />
                  </label>
                  <button type="submit" className="button button--primary" disabled={busy || !reason.trim() || !previewOpened}>
                    <FileCheck2 size={15} aria-hidden="true" /> Save document decision
                  </button>
                  {!previewOpened && <p className="onboarding-help">Inspect the file before saving a decision.</p>}
                </form>
              </section>
            )}
              {error && <p className="inline-error onboarding-feedback" role="alert">{error}</p>}
            </div>
          </div>
        </AccessRequestDialog>
      )}
    </section>
  );
}

function FurtherVerificationQueue({
  token,
  refreshKey,
}: {
  token: string;
  refreshKey: number;
}) {
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<AsyncState<PageResult<VerificationRequest>>>({ kind: "loading" });
  const [selectedId, setSelectedId] = useState("");
  const queueHeading = useRef<HTMLHeadingElement>(null);
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { notifyError, notifySuccess } = useToast();

  const query = useMemo(
    () => new URLSearchParams({ limit: String(pageSize), offset: String(offset) }).toString(),
    [offset],
  );

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/verification-requests?${query}`,
      token,
      controller.signal,
    ).then((value) => parsePage(value, parseVerificationRequest))
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ kind: "ready", data });
        setSelectedId((current) => data.items.some((item) => item.id === current) ? current : "");
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResult({ kind: "error", message: failureMessage(failure) });
      });
    return () => controller.abort();
  }, [query, refreshKey, retry, token]);

  useEffect(() => {
    setDecision("");
    setReason("");
    setError("");
  }, [selectedId]);

  const items = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const closeDetail = () => {
    setSelectedId("");
    const triggerId = `verification-view-${selectedId}`;
    window.requestAnimationFrame(() => {
      (document.getElementById(triggerId) ?? queueHeading.current)?.focus({ preventScroll: true });
    });
  };
  const decisions = selected?.status === "SUBMITTED"
    ? ["under_review", "satisfied", "rejected"]
    : selected?.status === "UNDER_REVIEW"
      ? ["satisfied", "rejected"]
      : [];
  const requiredEvidenceVerified = selected
    ? selected.requirements.every((requiredType) => selected.documents.some(
      (item) => item.document_type === requiredType && item.verification_status === "VERIFIED",
    ))
    : false;

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!selected || !decision || !reason.trim()) {
      setError("Choose a verification decision and provide a reason.");
      return;
    }
    if (decision === "satisfied" && !requiredEvidenceVerified) {
      setError("Verify every requested evidence document before marking this request satisfied.");
      return;
    }
    if (
      decision === "rejected"
      && !window.confirm(`Reject further verification for ${selected.organization_name}?`)
    ) {
      return;
    }
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/verification-requests/${encodeURIComponent(selected.id)}/review`,
        token,
        { decision, reason: reason.trim() },
      );
      if (typeof response.status !== "string") {
        throw new Error("The verification review response did not contain a current status.");
      }
      notifySuccess(`Further verification updated to ${formatStatus(response.status)}.`);
      setDecision("");
      setReason("");
      closeDetail();
      setRetry((current) => current + 1);
    } catch (failure) {
      notifyError(failureMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="access-request-queue__card" aria-label="Further-verification queue">
      <div className="access-request-queue__card-heading">
        <div>
          <p className="eyebrow">Verification queue</p>
          <h2 ref={queueHeading} tabIndex={-1}>Further-verification requests</h2>
          <p>Review the required documents and decide whether the requested evidence is complete.</p>
        </div>
        <div className="access-request-queue__filter-tools">
          <span className="access-request-queue__count" role="status">{result.kind === "ready" ? `${total.toLocaleString("en-KE")} ${total === 1 ? "request" : "requests"}` : result.kind === "loading" ? "Loading…" : "Unavailable"}</span>
          <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={() => setRetry((value) => value + 1)}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>
      {result.kind === "error" ? (
        <div className="access-request-queue__state">
          <p className="inline-error" role="alert">{result.message}</p>
          <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button>
        </div>
      ) : (
        <>
          {result.kind === "loading" && <p className="access-request-queue__state">Loading verification requests…</p>}
          {result.kind === "ready" && items.length === 0 && <p className="access-request-queue__state">No further-verification requests are recorded.</p>}
          {items.length > 0 && <>
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Application</span><span>Status</span><span>Requested</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Further-verification requests">
              {items.map((item) => (
                <li key={item.id} className="access-request-queue__row">
                  <div className="access-request-queue__organization"><strong>{item.organization_name}</strong><span>{item.application_reference}</span></div>
                  <div className="access-request-queue__person"><strong>{formatStatus(item.onboarding_method)}</strong><small>{item.requirements.length} required evidence types</small></div>
                  <div className="access-request-queue__status"><StatusBadge value={item.status} /></div>
                  <time dateTime={item.requested_at}>{formatTimestamp(item.requested_at)}</time>
                  <button id={`verification-view-${item.id}`} type="button" className="button button--secondary access-request-queue__view"
                    aria-haspopup="dialog" aria-label={`View verification ${item.application_reference} for ${item.organization_name}`} onClick={() => setSelectedId(item.id)}>
                    <Eye size={16} aria-hidden="true" /> View
                  </button>
                </li>
              ))}
            </ul>
          </>}
          <QueuePagination offset={offset} total={total} loading={result.kind === "loading"} onChange={setOffset} />
        </>
      )}
      {selected && (
        <AccessRequestDialog title={selected.organization_name} eyebrow="Further verification" metadata={`${selected.application_reference} · ${formatStatus(selected.onboarding_method)}`} closeLabel="Close verification details" onClose={closeDetail}>
          <div className="access-request-detail">
            <div className="access-request-detail__tab-panel">
              <div className="access-request-detail__context">
                <span>{formatStatus(selected.application_status)} · Organization {selected.organization_id}</span>
                <StatusBadge value={selected.status} />
              </div>
            <dl className="onboarding-contact-grid">
              <div><dt>Requested</dt><dd>{formatTimestamp(selected.requested_at)}</dd></div>
              <div><dt>Evidence submitted</dt><dd>{formatTimestamp(selected.submitted_at)}</dd></div>
              <div><dt>Current files</dt><dd>{selected.documents.length}</dd></div>
            </dl>
            <section className="onboarding-subsection">
              <h3>Applicant message</h3>
              <p className="onboarding-review-message">{selected.customer_message}</p>
            </section>
            <section className="onboarding-subsection">
              <h3>Required evidence</h3>
              {selected.requirements.length === 0
                ? <p className="onboarding-help">No evidence types were attached to this request.</p>
                : (
                  <ul className="onboarding-evidence-status-list">
                    {selected.requirements.map((requiredType) => {
                      const submittedDocument = selected.documents.find((item) => item.document_type === requiredType);
                      return (
                        <li key={requiredType}>
                          <span>{formatStatus(requiredType)}</span>
                          {submittedDocument
                            ? <StatusBadge value={submittedDocument.verification_status} />
                            : <StatusBadge value="missing" />}
                        </li>
                      );
                    })}
                  </ul>
                )}
              <p className="onboarding-help">Review files in the Submitted evidence tab. The API also prevents a satisfied decision while any requested type lacks verified evidence.</p>
            </section>
            {selected.status === "REQUESTED" && (
              <p className="onboarding-warning onboarding-warning--plain">
                <AlertTriangle size={17} aria-hidden="true" />
                Waiting for the applicant to upload and submit the requested evidence.
              </p>
            )}
            {decisions.length > 0 && (
              <section className="onboarding-subsection">
                <h3>Verification decision</h3>
                <form className="onboarding-action-form" onSubmit={(event) => void submitReview(event)}>
                  <label>
                    <span>Decision</span>
                    <select value={decision} onChange={(event) => setDecision(event.target.value)}>
                      <option value="">Choose a decision</option>
                      {decisions.map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Reason shown to the applicant (required)</span>
                    <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={4000} rows={3} />
                  </label>
                  <button type="submit" className="button button--primary" disabled={busy || !decision || !reason.trim() || (decision === "satisfied" && !requiredEvidenceVerified)}>
                    <FileCheck2 size={15} aria-hidden="true" /> Save verification decision
                  </button>
                </form>
              </section>
            )}
              {error && <p className="inline-error onboarding-feedback" role="alert">{error}</p>}
            </div>
          </div>
        </AccessRequestDialog>
      )}
    </section>
  );
}

export function OnboardingReviewsPage({
  token,
  onNavigate,
  refreshKey,
}: {
  token: string;
  onNavigate: (page: AdminPage) => void;
  refreshKey: number;
}) {
  const [view, setView] = useState<"documents" | "verification">(() => (
    new URLSearchParams(window.location.search).get("review") === "verification"
      ? "verification"
      : "documents"
  ));

  const selectView = (next: "documents" | "verification") => {
    setView(next);
    const search = new URLSearchParams(window.location.search);
    search.set("review", next);
    window.history.replaceState({}, "", `${window.location.pathname}?${search.toString()}`);
  };

  return (
    <div className="access-request-queue">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Tenant management / onboarding</p>
          <h1>Onboarding evidence review</h1>
          <p>Review submitted organization documents and resolve further-verification requests before the application decision.</p>
        </div>
      </header>
      <WorkspaceTabs current="evidence" onNavigate={onNavigate} />
      <nav className="onboarding-tabs onboarding-review-tabs" aria-label="Evidence review queues">
        <button
          type="button"
          className={view === "documents" ? "onboarding-tabs__active" : ""}
          aria-current={view === "documents" ? "page" : undefined}
          onClick={() => selectView("documents")}
        >
          Submitted evidence
        </button>
        <button
          type="button"
          className={view === "verification" ? "onboarding-tabs__active" : ""}
          aria-current={view === "verification" ? "page" : undefined}
          onClick={() => selectView("verification")}
        >
          Further verification
        </button>
      </nav>
      {view === "documents"
        ? <DocumentReviewQueue token={token} refreshKey={refreshKey} />
        : <FurtherVerificationQueue token={token} refreshKey={refreshKey} />}
    </div>
  );
}
