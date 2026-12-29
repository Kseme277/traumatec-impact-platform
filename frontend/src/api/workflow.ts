import { apiFetch, ApiError } from "./client";
import type { RoleUtilisateur, Utilisateur, WorkflowStatus } from "../features/auth/types";

export interface WorkflowFileReview {
  id: string;
  generation_job_id: string;
  template_id: string | null;
  template_code: string;
  file_path: string | null;
  status: "pending" | "approved" | "rejected";
  comment: string | null;
  reviewed_by_id: number | null;
  reviewed_at: string | null;
  created_at: string;
  file_revision?: number;
}

export interface WorkflowStep {
  id: string;
  generation_job_id: string;
  step: string;
  action: string;
  actor_id: number | null;
  actor_name: string | null;
  comment: string | null;
  created_at: string;
}

export interface WorkflowState {
  job_id: string;
  event_id: string;
  event_title: string | null;
  project_number: string | null;
  status: string;
  workflow_status: WorkflowStatus;
  assigned_reviewer_id: number | null;
  assigned_validator_id: number | null;
  requested_by_id: number;
  zip_filename: string | null;
  files: WorkflowFileReview[];
  history: WorkflowStep[];
  phase_started_at?: string | null;
  phase_due_at?: string | null;
  is_overdue?: boolean;
}

export interface WorkflowQueueItem {
  id: string;
  event_id: string;
  workflow_status: WorkflowStatus;
  status: string;
  zip_filename: string | null;
  created_at: string;
  completed_at: string | null;
  requested_by_id: number;
  assigned_reviewer_id: number | null;
  event_title: string | null;
  project_number: string | null;
  phase_started_at?: string | null;
  phase_due_at?: string | null;
  is_overdue?: boolean;
  organizer_responsible_user_id?: number | null;
  event_start_date?: string | null;
  event_end_date?: string | null;
  event_city?: string | null;
  event_country?: string | null;
}

export interface WorkflowStats {
  generated: number;
  submitted: number;
  under_procedure_review: number;
  procedure_rejected: number;
  procedure_approved: number;
  under_final_validation: number;
  validator_rejected: number;
  approved: number;
  assigned_to_me: number;
  overdue: number;
}

export function fetchWorkflowStats(
  token: string | null,
  role: RoleUtilisateur | "admin" | "support" | "controle" | "validateur",
) {
  return apiFetch<WorkflowStats>(`/v1/workflow/stats?role=${role}`, token);
}

export function fetchWorkflowQueue(token: string | null, role: string, limit = 50, queueScope = "pending") {
  return apiFetch<WorkflowQueueItem[]>(
    `/v1/workflow/queue?role=${role}&limit=${limit}&queue_scope=${queueScope}`,
    token,
  );
}

export function fetchWorkflowState(token: string | null, jobId: string) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/workflow`, token);
}

export function submitPackage(token: string | null, jobId: string, reviewerId: number) {
  return apiFetch<{ workflow: WorkflowState; message?: string }>(`/v1/generations/${jobId}/submit`, token, {
    method: "POST",
    body: JSON.stringify({ reviewer_id: reviewerId }),
  });
}

export function assignReviewer(token: string | null, jobId: string, reviewerId?: number) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/assign-reviewer`, token, {
    method: "POST",
    body: JSON.stringify({ reviewer_id: reviewerId ?? null }),
  });
}

export function reviewFile(
  token: string | null,
  jobId: string,
  fileReviewId: string,
  status: "approved" | "rejected",
  comment?: string,
) {
  return apiFetch<WorkflowState>(
    `/v1/generations/${jobId}/file-reviews/${fileReviewId}/review`,
    token,
    {
      method: "POST",
      body: JSON.stringify({ status, comment: comment ?? null }),
    },
  );
}

export function saveFileComment(
  token: string | null,
  jobId: string,
  fileReviewId: string,
  comment: string | null,
) {
  return apiFetch<WorkflowState>(
    `/v1/generations/${jobId}/file-reviews/${fileReviewId}/comment`,
    token,
    {
      method: "POST",
      body: JSON.stringify({ comment }),
    },
  );
}

export function completeProcedure(token: string | null, jobId: string, validatorId: number) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/procedure/complete`, token, {
    method: "POST",
    body: JSON.stringify({ validator_id: validatorId }),
  });
}

export function rejectProcedure(token: string | null, jobId: string, comment: string) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/procedure/reject`, token, {
    method: "POST",
    body: JSON.stringify({ comment }),
  });
}

export function approveValidator(token: string | null, jobId: string) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/validator/approve`, token, { method: "POST" });
}

export function rejectValidator(token: string | null, jobId: string, comment: string) {
  return apiFetch<WorkflowState>(`/v1/generations/${jobId}/validator/reject`, token, {
    method: "POST",
    body: JSON.stringify({ comment }),
  });
}

export interface DeliverySentItem {
  id: string;
  to: string;
  cc: string | null;
  subject: string;
  sent_at: string;
  actor_name: string | null;
}

export interface DeliveryDraft {
  recipient_email: string;
  cc: string;
  subject: string;
  body: string;
  mailto_url: string;
  attachment_filename: string | null;
  attachment_size_bytes: number | null;
  smtp_enabled: boolean;
  sent: DeliverySentItem[];
}

export interface SendDeliveryResult {
  sent: boolean;
  reason: string | null;
  mailto_url: string | null;
}

export function fetchDeliveryDraft(token: string | null, jobId: string) {
  return apiFetch<DeliveryDraft>(`/v1/generations/${jobId}/delivery-draft`, token);
}

export function sendDelivery(
  token: string | null,
  jobId: string,
  payload: { to: string; cc: string | null; subject: string; body: string },
) {
  return apiFetch<SendDeliveryResult>(`/v1/generations/${jobId}/send-delivery`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchDeliveryMailto(token: string | null, jobId: string) {
  return apiFetch<{ mailto_url: string; recipient_email: string; subject: string }>(
    `/v1/generations/${jobId}/delivery-mailto`,
    token,
  );
}

export function fetchPackageFileRevision(
  token: string | null,
  jobId: string,
  templateCode: string,
) {
  return apiFetch<{ revision: number }>(
    `/v1/generations/${jobId}/files/${encodeURIComponent(templateCode)}/file-revision`,
    token,
  );
}

export interface PackageFileUploadResult {
  template_code: string;
  filename: string;
  revision: number;
  message: string;
}

export async function uploadPackageFileCorrection(
  token: string | null,
  jobId: string,
  templateCode: string,
  file: File,
): Promise<PackageFileUploadResult> {
  const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(
    `${API_BASE}/v1/generations/${jobId}/files/${encodeURIComponent(templateCode)}/upload`,
    { method: "POST", headers, body: form },
  );
  if (!response.ok) {
    let detail = "Import impossible";
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  return response.json() as Promise<PackageFileUploadResult>;
}

export async function downloadPackageFile(
  token: string | null,
  jobId: string,
  templateCode: string,
) {
  const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let revision = 0;
  try {
    const revisionResult = await fetchPackageFileRevision(token, jobId, templateCode);
    revision = revisionResult.revision;
  } catch {
    /* optional cache bust */
  }

  const response = await fetch(
    `${API_BASE}/v1/generations/${jobId}/files/${encodeURIComponent(templateCode)}/download?v=${revision}`,
    { headers, cache: "no-store" },
  );
  if (!response.ok) {
    let detail = "Téléchargement impossible";
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? templateCode;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function fetchUsersDirectory(token: string | null) {
  return apiFetch<Utilisateur[]>("/v1/notifications/directory", token);
}

export function fetchUsersByRole(token: string | null, role: RoleUtilisateur) {
  return apiFetch<Utilisateur[]>(`/v1/users/by-role/${role}`, token);
}
