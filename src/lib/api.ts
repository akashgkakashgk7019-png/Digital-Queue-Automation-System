export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown> | null;
  retryableWarmup?: boolean;
  constructor(
    message: string,
    status: number,
    data?: Record<string, unknown> | null,
    retryableWarmup = false
  ) {
    super(message);
    this.status = status;
    this.data = data ?? null;
    this.retryableWarmup = retryableWarmup;
  }
}

function isHtmlPayload(contentType: string | null, rawText: string): boolean {
  if (contentType && /text\/html/i.test(contentType)) return true;
  const trimmed = rawText.trimStart();
  return /^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed) || /<head[\s>]|<body[\s>]/i.test(trimmed.slice(0, 300));
}

function isProxyWarmupHtml(rawText: string): boolean {
  return /<title>\s*Starting Server\.\.\.\s*<\/title>|warmup\.html|server is starting/i.test(rawText);
}

const CONFIGURED_API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

function normalizeApiPath(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return CONFIGURED_API_BASE ? `${CONFIGURED_API_BASE}${normalized}` : normalized;
}

const DISPLAY_DEMO_SANITIZE_KEYS = new Set([
  'nameEn',
  'nameKn',
  'officeName',
  'officeNameEn',
  'officeNameKn',
  'address',
  'officeAddress',
  'feeNote',
  'reviewNotes',
  'demoNotice',
  'fullName',
  'citizenName',
  'employeeName',
]);

/**
 * Removes "DEMO DATA" tags and demo-related sentences for UI display only.
 * Never mutates PostgreSQL records or non-display fields (IDs, tokens, emails, URLs).
 */
export function stripDemoText(input: string): string {
  if (!input) return input;
  let out = input;
  // Remove full demo-related sentences
  out = out.replace(/[^.!?\n]*\bDEMO DATA\b[^.!?\n]*[.!?]?/gi, (match) => {
    // If this is a compound label like "Ballari City Corporation Civic Centre (DEMO DATA)"
    // or "DEMO DATA — Verify official tariff...", handle specifically below instead of erasing the whole line
    if (/^\s*DEMO DATA\s*[—–\-:]/i.test(match) || /\([^)]*DEMO DATA[^)]*\)/i.test(match)) {
      return match;
    }
    if (/\b(labelled as|labeled as|clearly tagged|demo fees|sample IoT)\b/i.test(match)) {
      return '';
    }
    return match;
  });
  out = out.replace(/\s*Demo\s+contact\/address\s+fields\s+retained\s+for\s+existing\s+queue\s+records\.?/gi, '');
  // Remove inline parenthetical suffixes such as "(Central Office — DEMO DATA)" -> "(Central Office)"
  out = out.replace(/\s*[—–\-]\s*DEMO DATA\b/gi, '');
  out = out.replace(/\s*[—–\-]\s*ಡೆಮೊ(\s*ಡೇಟಾ)?/g, '');
  // Remove standalone parenthetical tags: (DEMO DATA), (DEMO), (Demo Officer), (Demo Citizen), (ಡೆಮೊ), (ಡೆಮೊ ಡೇಟಾ)
  out = out.replace(/\s*\(\s*(?:DEMO DATA|DEMO|Demo Officer|Demo Citizen|ಡೆಮೊ ಡೇಟಾ|ಡೆಮೊ)\s*\)/gi, '');
  // Remove leading "DEMO DATA — " / "DEMO DATA: " prefixes on fee notes
  out = out.replace(/^\s*(?:DEMO DATA|ಡೆಮೊ ಡೇಟಾ)\s*[—–\-:]\s*/i, '');
  // Remove any remaining standalone "DEMO DATA" or "ಡೆಮೊ ಡೇಟಾ" words
  out = out.replace(/\bDEMO DATA\b/gi, '');
  out = out.replace(/ಡೆಮೊ ಡೇಟಾ/g, '');
  return out.replace(/\s{2,}/g, ' ').trim();
}

function sanitizeDisplayPayload(value: unknown, parentKey?: string): unknown {
  if (typeof value === 'string') {
    return parentKey && DISPLAY_DEMO_SANITIZE_KEYS.has(parentKey)
      ? stripDemoText(value)
      : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDisplayPayload(item));
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = sanitizeDisplayPayload(v, k);
    }
    return out;
  }
  return value;
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    formData?: FormData;
    idempotencyKey?: string;
    retries?: number;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const requestPath = normalizeApiPath(path);
  const timeoutMs = options.timeoutMs ?? (options.formData ? 45000 : 20000);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let fetchBody: BodyInit | undefined;
  if (options.formData) {
    fetchBody = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(options.body);
  }

  // Only retry safe GET requests or requests protected by an explicit idempotency key;
  // proxy warmup HTML (returned before the request reaches Express) can also be safely retried.
  const maxRetries =
    options.retries !== undefined
      ? options.retries
      : method === 'GET'
      ? 5
      : Boolean(options.idempotencyKey)
      ? 3
      : 0;
  const maxWarmupRetries = options.retries === 0 ? 0 : Math.max(maxRetries, 3);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxWarmupRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(requestPath, {
        method,
        headers,
        body: fetchBody,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type');
      const rawText = await res.text();
      const htmlDetected = isHtmlPayload(contentType, rawText);
      const warmupDetected = htmlDetected && isProxyWarmupHtml(rawText);

      let data: unknown = null;
      if (rawText.trim() && !htmlDetected) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }

      if (warmupDetected) {
        throw new ApiError(
          'Backend server is starting up. Please wait a moment and try again.',
          503,
          null,
          true
        );
      }

      if (!res.ok) {
        const parsedObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
        let message =
          (parsedObj && typeof parsedObj.error === 'string' && parsedObj.error) ||
          (parsedObj && typeof parsedObj.message === 'string' && parsedObj.message) ||
          '';

        if (!message) {
          if (res.status === 401) {
            message = 'Session expired or authentication required. Please sign in again.';
          } else if (res.status === 403) {
            message = 'Access denied (403). You do not have permission to perform this action.';
          } else if (res.status === 413) {
            message = 'Uploaded file exceeds the maximum allowed size limit (5 MB).';
          } else if (res.status >= 502 && res.status <= 504) {
            message = 'Backend server is temporarily unavailable. Please try again in a moment.';
          } else if (htmlDetected) {
            message = `The server returned an HTML error page (HTTP ${res.status}) instead of JSON. Please refresh and try again.`;
          } else {
            message = `Request failed with status ${res.status}.`;
          }
        }
        throw new ApiError(message, res.status, parsedObj);
      }

      if (data === null || typeof data !== 'object') {
        throw new ApiError(
          htmlDetected
            ? 'The server returned an HTML page instead of JSON. Please refresh the page and ensure the backend API is running.'
            : 'Unexpected empty or non-JSON response from the server. Please try again.',
          502
        );
      }

      return sanitizeDisplayPayload(data) as T;
    } catch (err) {
      let normalizedErr: unknown = err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        normalizedErr = new ApiError('Request timed out while connecting to the server. Please try again.', 504);
      } else if (!(err instanceof ApiError) && err instanceof TypeError) {
        normalizedErr = new ApiError('Unable to connect to the server. Check your connection and try again.', 0);
      }

      lastError = normalizedErr;
      if (normalizedErr instanceof ApiError) {
        // Never retry 4xx client validation/auth errors
        if (normalizedErr.status >= 400 && normalizedErr.status < 500) {
          throw normalizedErr;
        }
        // Safe retry when proxy returned warmup HTML before Express processed the request
        if (normalizedErr.retryableWarmup && attempt < maxWarmupRetries) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        if (attempt >= maxRetries) {
          throw normalizedErr;
        }
      } else if (attempt >= maxRetries) {
        throw normalizedErr;
      }
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

const KN_MONTHS_SHORT = [
  'ಜನ',
  'ಫೆಬ್ರ',
  'ಮಾರ್ಚ್',
  'ಏಪ್ರಿಲ್',
  'ಮೇ',
  'ಜೂನ್',
  'ಜುಲೈ',
  'ಆಗಸ್ಟ್',
  'ಸೆಪ್ಟೆಂ',
  'ಅಕ್ಟೋ',
  'ನವೆಂ',
  'ಡಿಸೆಂ',
];

export function formatIstDateTime(
  isoUtc: string | Date | null | undefined,
  lang: 'en' | 'kn' = 'en'
): string {
  if (!isoUtc) return '—';
  const d = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  if (Number.isNaN(d.getTime())) return '—';

  if (lang === 'kn') {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const day = get('day');
    const monthIdx = Math.max(0, Math.min(11, Number(get('month')) - 1));
    const year = get('year');
    const hour24 = Number(get('hour')) % 24;
    const minute = get('minute');
    const hour12 = String(hour24 % 12 || 12).padStart(2, '0');
    const period =
      hour24 < 12 ? 'ಬೆಳಿಗ್ಗೆ' : hour24 < 17 ? 'ಮಧ್ಯಾಹ್ನ' : hour24 < 20 ? 'ಸಂಜೆ' : 'ರಾತ್ರಿ';
    return `${day} ${KN_MONTHS_SHORT[monthIdx]} ${year}, ${period} ${hour12}:${minute} ಭಾ.ಮಾ.ಸ.`;
  }

  return (
    d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

async function fetchBinaryWithWarmupRetry(
  url: string,
  headers: Record<string, string>,
  fallbackError: string
): Promise<{ blob: Blob; contentType: string }> {
  const maxAttempts = 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(normalizeApiPath(url), {
        headers,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') || 'application/octet-stream';
      if (!res.ok) {
        const rawText = await res.text().catch(() => '');
        const htmlDetected = isHtmlPayload(contentType, rawText);
        if (htmlDetected && isProxyWarmupHtml(rawText) && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        let errBody: Record<string, unknown> | null = null;
        if (!htmlDetected && rawText.trim()) {
          try {
            errBody = JSON.parse(rawText) as Record<string, unknown>;
          } catch {
            errBody = null;
          }
        }
        const msg =
          (errBody && typeof errBody.error === 'string' && errBody.error) ||
          (res.status === 403
            ? 'Access denied. You do not have permission to view this file.'
            : fallbackError);
        throw new ApiError(msg, res.status, errBody);
      }

      if (/text\/html/i.test(contentType)) {
        const rawText = await res.text().catch(() => '');
        if (isProxyWarmupHtml(rawText) && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        throw new ApiError(
          'The server returned an HTML page instead of the requested file. Please refresh and try again.',
          502
        );
      }

      const blob = await res.blob();
      return { blob, contentType };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = new ApiError('File request timed out. Please try again.', 504);
      } else if (!(err instanceof ApiError) && err instanceof TypeError) {
        lastError = new ApiError('Unable to connect to the server. Check your connection and try again.', 0);
      } else {
        lastError = err;
      }
      if (lastError instanceof ApiError && lastError.status >= 400 && lastError.status < 500) {
        throw lastError;
      }
      if (attempt === maxAttempts - 1) {
        throw lastError;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export async function downloadAuthorizedDocument(
  docId: number,
  originalName: string,
  token: string
): Promise<void> {
  const { blob } = await fetchBinaryWithWarmupRetry(
    `/api/smart/documents/${docId}/download`,
    { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
    'Authorized document download failed.'
  );
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = originalName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

export async function fetchAuthorizedDocumentBlobUrl(
  docId: number,
  token: string
): Promise<{ url: string; contentType: string }> {
  const { blob, contentType } = await fetchBinaryWithWarmupRetry(
    `/api/smart/documents/${docId}/download`,
    { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
    'Unable to preview document.'
  );
  return { url: URL.createObjectURL(blob), contentType };
}

export async function fetchComplaintPhotoBlobUrl(
  storedPath: string
): Promise<{ url: string; contentType: string }> {
  const { blob, contentType } = await fetchBinaryWithWarmupRetry(
    storedPath,
    { 'X-Requested-With': 'XMLHttpRequest' },
    'Unable to load complaint photograph from server.'
  );
  return { url: URL.createObjectURL(blob), contentType };
}

export async function reuploadAuthorizedDocument(
  docId: number,
  file: File,
  token: string
): Promise<{ message: string; document: { id: number; originalName: string; fileAvailable: boolean } }> {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetch(`/api/smart/documents/${docId}/reupload`, {
    method: 'POST',
    token,
    formData,
    timeoutMs: 45000,
  });
}

export async function reuploadComplaintPhoto(
  complaintId: number,
  file: File,
  token: string
): Promise<{ message: string; image: { id: number; storedPath: string; originalName: string; fileAvailable: boolean } }> {
  const formData = new FormData();
  formData.append('photo', file);
  return apiFetch(`/api/citizen/complaints/${complaintId}/reupload-photo`, {
    method: 'POST',
    token,
    formData,
    timeoutMs: 45000,
  });
}

export function uploadFormDataWithProgress<T>(
  path: string,
  formData: FormData,
  token: string | null | undefined,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', normalizeApiPath(path), true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct);
      }
    };
    xhr.onload = () => {
      if (onProgress) onProgress(100);
      const contentType = xhr.getResponseHeader('content-type');
      const rawText = xhr.responseText || '';
      const htmlDetected = isHtmlPayload(contentType, rawText);
      let parsed: Record<string, unknown> | null = null;
      if (!htmlDetected && rawText.trim()) {
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed) {
        resolve(parsed as T);
      } else {
        let msg =
          (parsed && typeof parsed.error === 'string' && parsed.error) ||
          (parsed && typeof parsed.message === 'string' && parsed.message) ||
          '';
        if (!msg) {
          if (htmlDetected && isProxyWarmupHtml(rawText)) {
            msg = 'Backend server is starting up. Please retry your upload in a moment.';
          } else if (xhr.status === 413) {
            msg = 'Uploaded file exceeds the maximum allowed size limit (5 MB).';
          } else if (xhr.status === 403) {
            msg = 'Access denied (403). You do not have permission to upload this file.';
          } else if (htmlDetected) {
            msg = 'The server returned an HTML page instead of JSON. Please refresh the page and ensure the backend API is running.';
          } else {
            msg = `Upload failed with status ${xhr.status}.`;
          }
        }
        reject(new ApiError(msg, xhr.status || 500, parsed));
      }
    };
    xhr.onerror = () => {
      reject(new ApiError('Unable to upload file. Check your connection and try again.', 0));
    };
    xhr.ontimeout = () => {
      reject(new ApiError('File upload timed out. Please try again.', 504));
    };
    xhr.timeout = 45000;
    xhr.send(formData);
  });
}

