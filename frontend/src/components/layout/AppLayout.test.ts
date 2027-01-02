import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderLayout, renderPageIntoLayout } from './AppLayout';
import { appStore, authActions } from '../../state/appState';

describe('mobile editor title row fullscreen behavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the title row inside the fullscreen editor and restores it on exit', () => {
    document.body.innerHTML = '<div id="app"></div>';
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });

    const app = document.getElementById('app')!;
    const shell = renderLayout();
    app.append(shell);
    const modal = document.createElement('div');
    modal.className = 'editor-modal-surface';
    const titleRow = document.createElement('div');
    titleRow.className = 'editor-title-row';
    modal.append(titleRow);
    renderPageIntoLayout(shell, modal);

    const mobileHeader = shell.querySelector('.nav-mobile-header')!;
    expect(mobileHeader.contains(titleRow)).toBe(true);

    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: modal });
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(modal.contains(titleRow)).toBe(true);

    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(mobileHeader.contains(titleRow)).toBe(true);

    (shell as any).__unsubscribe();
  });
});

describe('footer theme controls', () => {
  it('reflects and persists the selected application theme', () => {
    document.body.innerHTML = '<div id="app"></div>';
    authActions.setTheme('dark');
    const shell = renderLayout();
    document.getElementById('app')!.append(shell);

    const themeSelect = shell.querySelector<HTMLSelectElement>('[aria-label="Application theme"]')!;
    expect(themeSelect.value).toBe('dark');

    themeSelect.value = 'nord';
    themeSelect.dispatchEvent(new Event('change', { bubbles: true }));

    expect(appStore.getState().theme).toBe('nord');
    expect(JSON.parse(localStorage.getItem('my_spa_app_state') || '{}').state.theme).toBe('nord');
    expect(themeSelect.value).toBe('nord');
    expect(shell.querySelector('[aria-label="Editor theme"]')).toBeNull();

    (shell as any).__unsubscribe();
    authActions.setTheme('dark');
  });
});
