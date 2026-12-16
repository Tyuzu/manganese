import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authActions } from '../state/appState';
import { apiFetch, buildMediaOperationRequest, getVideoExportStatus, processMediaOnServer } from './api';

describe('API success and failure responses', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('parses successful JSON and sends credentials', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }) as Response);

    await expect(apiFetch('/health')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('/api/v1/health', expect.objectContaining({ credentials: 'include', method: 'GET' }));
  });

  it('throws server error messages and handles 204 responses', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: 'Invalid payload' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    }) as Response);
    await expect(apiFetch('/bad')).rejects.toThrow('Invalid payload');

    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));
    await expect(apiFetch('/done')).resolves.toBeUndefined();
  });

  it('clears auth and dispatches unauthorized on 401', async () => {
    authActions.login('admin', ['admin']);
    const unauthorized = vi.fn();
    window.addEventListener('auth:unauthorized', unauthorized);
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    }) as Response);

    await expect(apiFetch('/secure', { requiresAuth: true })).rejects.toThrow('Unauthorized');
    expect(authActions).toBeDefined();
    expect(appStateSnapshot()).toBe(false);
    expect(unauthorized).toHaveBeenCalled();
  });

  it('blocks requiresAuth calls before fetch for a guest', async () => {
    authActions.logout();
    await expect(apiFetch('/secure', { requiresAuth: true })).rejects.toThrow('Authentication required');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('routes media operations and polls FFmpeg status', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, status: 'queued', jobId: 'job-1' }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, status: 'completed', progress: 100, output: '/tmp/result.mp4' }), { status: 200, headers: { 'content-type': 'application/json' } }));

    const payload = buildMediaOperationRequest('video-export', 'video', 'clip.mp4', 'data:video/mp4;base64,AAAA', { async: true });
    await expect(processMediaOnServer(payload)).resolves.toMatchObject({ status: 'queued', jobId: 'job-1' });
    await expect(getVideoExportStatus('job-1')).resolves.toMatchObject({ status: 'completed', progress: 100 });
  });
});

import { appStore } from '../state/appState';
function appStateSnapshot() { return appStore.getState().isAuthenticated; }
