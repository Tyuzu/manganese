import { beforeEach, describe, expect, it } from 'vitest';
import { setRememberPdfWorkspace, shouldRememberPdfWorkspace } from './storage';

describe('PDF workspace remember preference', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('remembers PDF workspaces by default', () => {
    expect(shouldRememberPdfWorkspace()).toBe(true);
  });

  it('persists the opt-out choice and can be re-enabled', () => {
    setRememberPdfWorkspace(false);
    expect(shouldRememberPdfWorkspace()).toBe(false);

    setRememberPdfWorkspace(true);
    expect(shouldRememberPdfWorkspace()).toBe(true);
  });
});
