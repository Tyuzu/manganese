const ACTIVE_PROJECT_KEY = 'picslate:image-studio.active-project';

export function rememberActiveProject(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    else localStorage.removeItem(ACTIVE_PROJECT_KEY);
  } catch {
    // Persistence is optional when storage is disabled.
  }
}

export function getRememberedActiveProject(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function hasRememberedActiveProject(): boolean {
  return getRememberedActiveProject() !== null;
}
