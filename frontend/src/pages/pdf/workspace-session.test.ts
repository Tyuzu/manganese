import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedPdfWorkspace } from './storage';

const storageMocks = vi.hoisted(() => ({
  clearPdfWorkspace: vi.fn(),
  loadPdfWorkspace: vi.fn(),
  savePdfWorkspace: vi.fn(),
  setRememberPdfWorkspace: vi.fn(),
  shouldRememberPdfWorkspace: vi.fn(() => true),
}));

vi.mock('./storage', () => ({
  ...storageMocks,
}));

import { createPdfWorkspaceSession } from './workspace-session';

function createSession() {
  const snapshot = { fileName: 'last.pdf' } as SavedPdfWorkspace;
  const deps = {
    buildSnapshot: vi.fn(() => snapshot),
    isDestroyed: vi.fn(() => false),
    hasUploadedFile: vi.fn(() => false),
    loadDocumentFile: vi.fn(async () => undefined),
    getUploadedFile: vi.fn(() => null),
    applySnapshot: vi.fn(),
    refresh: vi.fn(async () => undefined),
    showToast: vi.fn(),
  };

  return { session: createPdfWorkspaceSession(deps), deps, snapshot };
}

describe('PDF workspace persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    storageMocks.shouldRememberPdfWorkspace.mockReturnValue(true);
    storageMocks.savePdfWorkspace.mockResolvedValue(undefined);
    storageMocks.clearPdfWorkspace.mockResolvedValue(undefined);
    storageMocks.loadPdfWorkspace.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('autosaves the current PDF workspace after changes settle', async () => {
    const { session, snapshot } = createSession();

    session.scheduleAutoSave();
    await vi.advanceTimersByTimeAsync(500);

    expect(storageMocks.savePdfWorkspace).toHaveBeenCalledWith(snapshot);
  });

  it('deletes saved workspace and cancels pending autosave when remembering is disabled', async () => {
    const { session } = createSession();

    session.scheduleAutoSave();
    await session.setRemembering(false);
    await vi.advanceTimersByTimeAsync(500);

    expect(storageMocks.setRememberPdfWorkspace).toHaveBeenCalledWith(false);
    expect(storageMocks.clearPdfWorkspace).toHaveBeenCalledTimes(1);
    expect(storageMocks.savePdfWorkspace).not.toHaveBeenCalled();
  });

  it('does not restore a saved PDF when remembering is disabled', async () => {
    storageMocks.shouldRememberPdfWorkspace.mockReturnValue(false);
    const { session } = createSession();

    await session.restoreSavedWorkspace();

    expect(storageMocks.loadPdfWorkspace).not.toHaveBeenCalled();
  });
});
