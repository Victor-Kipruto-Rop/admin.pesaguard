import { adminRequest, adminApiUrl, type ApiResult } from "../lib/api";

export type Queue<T> = { items: T[]; total: number; status_counts?: Record<string, number> };
export type Intake = {
  id: string; reference: string; full_name: string; email: string; organization_name: string;
  status: string; created_at: string; updated_at: string; converted: boolean; case_id?: string | null;
  customer_visible_update?: string | null; details?: Record<string, unknown>;
};
export type IntakeDetail = { request: Intake; events: { event_type: string; from_status: string | null; to_status: string | null; created_at: string }[] };
export type Case = {
  id: string; source_request_id: string | null; organization_id: string | null; assigned_to_user_id: string | null;
  invitation_id: string | null; invitation_status?: string | null; application_reference?: string | null;
  status: string; created_at: string; updated_at: string; details?: Record<string, unknown>;
};
export type EvidenceDocument = {
  id: string; document_type: string; file_name: string; version: number;
  uploaded_at: string; verification_status: string; rejection_reason: string | null;
};
export type Application = {
  application_reference: string; assisted_case_id: string | null; organization_id: string;
  organization_name: string; method: string; status: string; provisioning_status: string;
  current_step: string; organization_verification_status: string;
  submitted_at: string | null; created_at: string;
  evidence_documents?: EvidenceDocument[];
  supplemental_evidence_types?: string[];
  supplemental_verification?: { id: string; status: string; requirements: string[]; customer_message: string; submitted_at: string | null } | null;
  organization_verification_review?: { job_id: string; status: "review_required" } | null;
  information_requests: { id: string; section: string; status: string; requested_information: string; responsible_party: string; due_at: string | null; response?: string | null }[];
};
export type Invitation = { id: string; email: string; role: string; status: string; provider_status: string; expires_at: string };
export type Representative = { user_id: string; name: string; role: string; open_case_count: number };
export type Match = { id: string; name: string; status: string };
export type Provisioning = {
  application_reference: string; application_status: string; provisioning_status: string;
  job: { status: string; attempt_count: number; last_error_code: string | null; completed_at: string | null } | null;
  steps: { attempt_number: number; step_order: number; step_key: string; status: string; error_code: string | null }[];
};
export const PAGE_SIZE = 20;
export const adminPath = "/api/v1/auth/onboarding/admin";
const id = (value: string) => encodeURIComponent(value);
const page = (offset: number, status = "") => new URLSearchParams({ offset: String(offset), limit: String(PAGE_SIZE), ...(status ? { status } : {}) });
const applicationScope = (reference: string) => "?method=ASSISTED&application_reference=" + id(reference);
const get = <T>(path: string, signal?: AbortSignal) => adminRequest<T>(adminPath + path, { signal, cache: "no-store" });
const change = <T>(path: string, method = "POST", body: Record<string, unknown> = {}, headers?: Record<string, string>): Promise<ApiResult<T>> =>
  adminRequest<T>(adminPath + path, { method, body: JSON.stringify(body), headers });
export const assisted = {
  access: (signal?: AbortSignal) => get<{ allowed: boolean }>("/assisted-access", signal),
  intake: (offset: number, status: string, signal?: AbortSignal) => get<Queue<Intake>>("/assisted-requests?" + page(offset, status), signal),
  request: (key: string, signal?: AbortSignal) => get<IntakeDetail>("/assisted-requests/" + id(key), signal),
  updateRequest: (key: string, body: Record<string, unknown>, operationId: string) =>
    change<{ notification_queued: boolean }>("/assisted-requests/" + id(key), "PATCH", body, { "Idempotency-Key": operationId }),
  matches: (search: string) => get<{ items: Match[] }>("/organizations/matches?search=" + id(search)),
  convert: (key: string, organization: string) => change<{ case: Case }>("/assisted-requests/" + id(key) + "/convert", "POST", organization ? { existing_organization_id: organization } : {}),
  cases: (offset: number, status: string, signal?: AbortSignal) => get<Queue<Case>>("/assisted-cases?" + page(offset, status), signal),
  case: (key: string, signal?: AbortSignal) => get<{ case: Case }>("/assisted-cases/" + id(key), signal),
  representatives: (signal?: AbortSignal) => get<{ items: Representative[] }>("/assisted-representatives", signal),
  assign: (key: string, user: string, reason: string) => change<{ case: Case }>("/assisted-cases/" + id(key), "PATCH", { assigned_to_user_id: user || null, assignment_reason: reason.trim() }),
  invite: (key: string) => change<{ invitation: Invitation; email_accepted: boolean; delivery_confirmed: boolean }>("/assisted-cases/" + id(key) + "/invite-administrator"),
  invitation: (key: string, signal?: AbortSignal) => get<{ invitation: Invitation }>("/invitations/" + id(key), signal),
  manageInvitation: (key: string, action: "resend" | "revoke") => change<{ email_accepted?: boolean; email_provider_accepted?: boolean }>("/invitations/" + id(key) + "/" + action),
  applications: (offset: number, status: string, signal?: AbortSignal) => get<Queue<Application>>("/applications?" + page(offset, status) + "&method=ASSISTED&scope=staff_assisted", signal),
  application: (key: string, signal?: AbortSignal) => get<{ application: Application }>("/applications/" + id(key), signal),
  review: (key: string, body: Record<string, unknown>) => change<{ application_status: string }>("/applications/" + id(key) + "/review?method=ASSISTED", "POST", body),
  resolveCorrection: (application: string, request: string) =>
    change<{ information_request: { status: string } }>("/information-requests/" + id(request) + "/resolve" + applicationScope(application), "POST", { resolution: "resolved" }),
  evidenceDownload: (organization: string, application: string, document: string) =>
    adminApiUrl(adminPath + "/organizations/" + id(organization) + "/documents/" + id(document) + "/download" + applicationScope(application)),
  reviewEvidence: (application: string, document: string, decision: "verify" | "request_reupload", reason: string, operationId: string) =>
    change<{ status: string }>("/documents/" + id(document) + "/review" + applicationScope(application), "POST", { decision, reason: reason.trim() }, { "Idempotency-Key": operationId }),
  decideOrganizationVerification: (application: string, job: string, decision: "approve" | "reject", reason: string, operationId: string) =>
    adminRequest<{ status: string }>("/api/v1/auth/review/onboarding-verification/" + id(job) + applicationScope(application), {
      method: "POST", body: JSON.stringify({ decision, reason: reason.trim() }), headers: { "Idempotency-Key": operationId },
    }),
  reviewSupplemental: (application: string, request: string, decision: "under_review" | "satisfied" | "rejected", reason: string) =>
    change<{ status: string }>("/verification-requests/" + id(request) + "/review" + applicationScope(application), "POST", { decision, reason: reason.trim() }),
  provisioning: (org: string, ref: string, signal?: AbortSignal) => get<Provisioning>("/organizations/" + id(org) + "/provisioning?method=ASSISTED&application_reference=" + id(ref), signal),
  retry: (org: string, ref: string) => change<Provisioning>("/organizations/" + id(org) + "/provisioning/retry?method=ASSISTED&application_reference=" + id(ref)),
};

export function label(value: string) {
  return value.toLowerCase().replace(/[_-]/g, " ").replace(/^./, char => char.toUpperCase());
}
export function errorCopy(result: ApiResult<unknown>) {
  const messages: Record<string, string> = {
    reviewer_separation_of_duties: "A different platform reviewer must make this decision. Staff who prepared the case, assigned it, or previously worked on it cannot review their own work.",
    information_request_not_responded: "Only a current applicant or representative response can be marked resolved.",
    information_request_not_reviewable: "This application is no longer open for correction review.",
    information_request_not_found: "The correction is not part of this assisted application.",
    document_not_found: "The current document could not be found on this assisted application.",
    document_review_not_allowed: "Document verification is closed for this application.",
    document_not_reviewable: "This document cannot be reviewed in its current state.",
    invalid_verification_requirements: "Choose at least one supported evidence type.",
    further_verification_already_open: "This application already has an open supplemental verification request.",
    verification_request_not_reviewable: "This request is no longer open for review or has not yet been submitted.",
    verification_evidence_changed: "Required evidence changed after submission. Review the current files before taking another decision.",
    further_verification_pending: "Complete the additional verification requirements before approval.",
    application_not_reviewable: "This application moved to a different status. Refresh before making another decision.",
    assisted_case_unavailable: "The linked assisted case is no longer available for review.",
    assisted_application_owner_unconfirmed: "The applicant has not been confirmed as this workspace’s owner. Review cannot proceed.",
    case_not_editable: "This case can no longer be edited. Refresh to see its current status.",
    invitation_expired: "This invitation has expired. Refresh before issuing a new invitation.",
    csrf_origin_denied: "The API does not allow changes from this admin site. Ask a platform operator to verify the admin origin configuration.",
    assisted_case_not_editable: "This case or accepted invitation is locked. Refresh to see its current status.",
    invitation_not_resendable: "This invitation is no longer pending and cannot be resent.",
    invitation_not_revokeable: "Only a pending invitation can be revoked.",
    invitation_email_unavailable: "The email provider did not accept the invitation. Refresh before retrying.",
    provisioning_application_changed: "The organization now has a different application. No provisioning retry was made.",
    activation_requirements_pending: "Provisioning is still blocked. Review the recorded steps and resolve the requirements before retrying.",
    ineligible_case_assignee: "The selected user is no longer eligible. Refresh the representatives list.",
    organization_already_exists: "This organization already exists. Search for an eligible draft before converting.",
    insufficient_permissions: "Your session does not have the required platform onboarding permission.",
  };
  return (result.code && messages[result.code]) || result.error || "The request could not be completed.";
}

