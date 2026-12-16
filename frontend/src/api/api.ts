import { appStore, authActions } from '../state/appState';
import { AppError, notifyError } from '../errorHandling';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/+$/, '');

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiOptions extends RequestInit {
  requiresAuth?: boolean;
  method?: ApiMethod;
}

function getAuthHeaders(customHeaders?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};

  if (customHeaders instanceof Headers) {
    customHeaders.forEach((value, key) => {
      headers[key] = value;
    });
    return headers;
  }

  if (Array.isArray(customHeaders)) {
    for (const [key, value] of customHeaders) {
      headers[key] = value;
    }
    return headers;
  }

  if (customHeaders && typeof customHeaders === 'object') {
    Object.assign(headers, customHeaders as Record<string, string>);
  }

  return headers;
}

async function readJsonResponse<T>(response: Response): Promise<T | undefined> {
  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export async function apiFetch<T = unknown>(endpoint: string, options: ApiOptions = {}): Promise<T> {
  const { requiresAuth = false, method = 'GET', headers: customHeaders, body, ...customOptions } = options;
  const headers = getAuthHeaders(customHeaders);

  if (body !== undefined && body !== null && !(body instanceof FormData) && !(typeof body === 'string')) {
    headers['Content-Type'] = 'application/json';
  }

  if (requiresAuth) {
    const state = appStore.getState();
    if (!state.isAuthenticated) {
      const error = new AppError('Authentication required', { status: 401, code: 'AUTH_REQUIRED', source: 'api' });
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
      throw error;
    }
  }

  const requestInit: RequestInit = {
    ...customOptions,
    method: method.toUpperCase(),
    headers,
    credentials: 'include',
  };

  if (body !== undefined && body !== null && !(body instanceof FormData) && !(typeof body === 'string')) {
    const jsonBody = JSON.stringify(body);
    if (jsonBody.length > 128 * 1024 && typeof CompressionStream !== 'undefined') {
      const stream = new Blob([jsonBody]).stream().pipeThrough(new CompressionStream('gzip'));
      requestInit.body = stream;
      (requestInit as RequestInit & { duplex?: 'half' }).duplex = 'half';
      headers['Content-Encoding'] = 'gzip';
    } else {
      requestInit.body = jsonBody;
    }
  } else if (body !== undefined && body !== null) {
    requestInit.body = body as BodyInit;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, requestInit);
  } catch (error) {
    throw notifyError(
      error instanceof Error
        ? new AppError(error.message || 'Network request failed', { code: 'NETWORK_ERROR', source: 'api' })
        : new AppError('Network request failed', { code: 'NETWORK_ERROR', source: 'api' }),
      'Network request failed'
    );
  }

  if (response.status === 401) {
    authActions.logout();
    const error = new AppError('Unauthorized', { status: 401, code: 'UNAUTHORIZED', source: 'api' });
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    throw notifyError(error, 'Unauthorized');
  }

  if (!response.ok) {
    const errorData =
      (await readJsonResponse<{ error?: string; message?: string; code?: string; requestId?: string }>(response).catch(
        () => ({}) as { error?: string; message?: string; code?: string; requestId?: string }
      )) ?? {};
    const error = new AppError(errorData.error || errorData.message || `HTTP error ${response.status}`, {
      status: response.status,
      code: errorData.code,
      requestId: errorData.requestId,
      source: 'api',
    });
    throw notifyError(error, `HTTP error ${response.status}`);
  }

  return (await readJsonResponse<T>(response)) as T;
}

export interface MediaServerProcessRequest {
  operation: string;
  mediaType?: 'image' | 'video' | 'scan' | 'pdf' | 'document' | 'media';
  fileName?: string;
  dataUrl?: string;
  file?: Blob;
  mode?: 'browser' | 'server';
  metadata?: Record<string, unknown>;
}

function buildMediaFormData(payload: MediaServerProcessRequest): FormData {
  const form = new FormData();
  form.set('operation', payload.operation);
  form.set('mediaType', payload.mediaType || 'media');
  form.set('fileName', payload.fileName || 'media.bin');
  form.set('mode', payload.mode || 'server');
  form.set('metadata', JSON.stringify(payload.metadata || {}));
  if (payload.file) {
    form.set('file', payload.file, payload.fileName || 'media.bin');
  }
  return form;
}

export interface VideoExportStatusResponse {
  ok: boolean;
  jobId?: string;
  status?: string;
  message?: string;
  fileName?: string;
  output?: string;
  progress?: number;
  error?: string;
}

export interface MediaOperationResponse {
  ok: boolean;
  mode: string;
  operation: string;
  message: string;
  fileName?: string;
  size?: number;
  output?: string;
  status?: string;
  jobId?: string;
  progress?: number;
  error?: string;
}

export function buildMediaOperationRequest(
  operation: string,
  mediaType: MediaServerProcessRequest['mediaType'],
  fileName: string,
  dataUrl?: string,
  metadata?: Record<string, unknown>
): MediaServerProcessRequest {
  return {
    operation,
    mediaType,
    fileName,
    dataUrl,
    mode: 'server',
    metadata,
  };
}

export const api = {
  get: <T = unknown>(endpoint: string, options: Omit<ApiOptions, 'method' | 'body'> = {}) =>
    apiFetch<T>(endpoint, { ...options, method: 'GET' }),
  post: <T = unknown>(endpoint: string, body?: unknown, options: Omit<ApiOptions, 'method' | 'body'> = {}) =>
    apiFetch<T>(endpoint, { ...options, method: 'POST', body: body as BodyInit | undefined }),
  put: <T = unknown>(endpoint: string, body?: unknown, options: Omit<ApiOptions, 'method' | 'body'> = {}) =>
    apiFetch<T>(endpoint, { ...options, method: 'PUT', body: body as BodyInit | undefined }),
  patch: <T = unknown>(endpoint: string, body?: unknown, options: Omit<ApiOptions, 'method' | 'body'> = {}) =>
    apiFetch<T>(endpoint, { ...options, method: 'PATCH', body: body as BodyInit | undefined }),
  delete: <T = unknown>(endpoint: string, options: Omit<ApiOptions, 'method' | 'body'> = {}) =>
    apiFetch<T>(endpoint, { ...options, method: 'DELETE' }),
};

export async function exportVideoWithFFmpeg(payload: MediaServerProcessRequest) {
  const body = payload.file ? buildMediaFormData(payload) : {
    ...payload,
    operation: payload.operation || 'video-export',
    mediaType: 'video',
    mode: payload.mode ?? 'server',
    metadata: payload.metadata ?? {},
  };
  return api.post<{
    ok: boolean;
    mode: string;
    operation: string;
    message: string;
    fileName?: string;
    size?: number;
    output?: string;
    status?: string;
    jobId?: string;
    progress?: number;
    error?: string;
  }>('/video/export', body);
}

export async function getVideoExportStatus(jobId: string) {
  return api.get<VideoExportStatusResponse>(`/video/export/status?jobId=${encodeURIComponent(jobId)}`);
}

export async function downloadVideoFromServer(path: string, fileName?: string) {
  const safeFileName = encodeURIComponent(fileName || 'rendered-video.mp4');
  const safePath = encodeURIComponent(path);
  const response = await fetch(`${API_BASE}/video/download?path=${safePath}&fileName=${safeFileName}`);

  if (!response.ok) {
    throw new Error('Video download failed');
  }

  const blob = await response.blob();
  if (!blob.size) {
    throw new Error('The rendered video download was empty.');
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName || 'rendered-video.mp4';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

  return blob;
}

export async function processMediaOnServer(payload: MediaServerProcessRequest) {
  const mediaType = payload.mediaType ?? 'media';
  const endpoint =
    mediaType === 'video'
      ? payload.operation === 'video-export' || payload.operation === 'ffmpeg-export'
        ? '/video/export'
        : '/video/process'
      : mediaType === 'scan'
        ? '/scan/process'
        : mediaType === 'pdf'
          ? '/pdf/process'
          : mediaType === 'image'
            ? '/image/process'
            : '/media/process';

  return api.post<{ ok: boolean; mode: string; operation: string; message: string; fileName?: string; size?: number; output?: string }>(
    endpoint,
    payload.file
      ? buildMediaFormData(payload)
      : {
          ...payload,
          mode: payload.mode ?? 'server',
          metadata: payload.metadata ?? {},
        }
  );
}
