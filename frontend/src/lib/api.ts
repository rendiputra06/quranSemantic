import type { ApiEnvelope, ApiErrorPayload } from "@/lib/types/api";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Array<{ field: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (MUTATING_METHODS.has(method)) {
    const csrfToken = readCookie("csrf_token");
    if (csrfToken) {
      headers.set("X-CSRF-Token", csrfToken);
    }
  }

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  let payload: ApiEnvelope<T> | ApiErrorPayload | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T> | ApiErrorPayload;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    const errPayload = payload as ApiErrorPayload | null;
    throw new ApiError(
      response.status,
      errPayload?.error?.code || "REQUEST_FAILED",
      errPayload?.error?.message || "Permintaan gagal diproses oleh server.",
      errPayload?.error?.details
    );
  }

  return payload as ApiEnvelope<T>;
}

