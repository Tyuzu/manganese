import { afterEach, describe, expect, it } from 'vitest';
import { getRememberedActiveProject, hasRememberedActiveProject, rememberActiveProject } from './active-project';

describe('remembered active image project', () => {
  afterEach(() => localStorage.removeItem('picslate:image-studio.active-project'));

  it('stores the active project id for reload restoration', () => {
    rememberActiveProject('project-123');

    expect(getRememberedActiveProject()).toBe('project-123');
    expect(hasRememberedActiveProject()).toBe(true);
  });

  it('clears the active project after it is closed', () => {
    rememberActiveProject('project-123');
    rememberActiveProject(null);

    expect(getRememberedActiveProject()).toBeNull();
    expect(hasRememberedActiveProject()).toBe(false);
  });
});
