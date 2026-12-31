import { describe, expect, it } from 'vitest';
import { buildImageStudioShell, selectImageStudioPanel } from './dom';

describe('Image Studio tool tabs', () => {
  it('associates each tab with its own mounted tool panel', () => {
    const shell = buildImageStudioShell();
    const tabs = Array.from(shell.querySelectorAll<HTMLButtonElement>('.ie-sidebar-tabs [role="tab"]'));
    const panels = Array.from(shell.querySelectorAll<HTMLElement>('.ie-tab-panel[role="tabpanel"]'));

    expect(tabs.map((tab) => tab.textContent)).toEqual(['Tools', 'Crop', 'Masks', 'Adjust', 'Text', 'Export']);
    expect(panels).toHaveLength(tabs.length);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].tabIndex).toBe(0);

    tabs.forEach((tab, index) => {
      const panel = shell.querySelector<HTMLElement>(`#${tab.getAttribute('aria-controls')}`);
      expect(panel).not.toBeNull();
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
      expect(panel?.hidden).toBe(index !== 0);
      expect(panel?.querySelectorAll('.ie-section').length).toBeGreaterThan(0);
    });

    expect(shell.querySelector('[data-role="filter-controls"]')?.closest('.ie-tab-panel')?.dataset.panel).toBe('adjust');
    expect(shell.querySelector('[data-role="text-font"]')?.closest('.ie-tab-panel')?.dataset.panel).toBe('text');
    expect(shell.querySelector('[data-role="quality"]')?.closest('.ie-tab-panel')?.dataset.panel).toBe('export');
    expect(shell.querySelector('[data-role="export-format"]')?.closest('.ie-tab-panel')?.dataset.panel).toBe('export');
    expect(shell.querySelector('[data-role="saved-projects"]')?.closest('.ie-tab-panel')?.dataset.panel).toBe('export');
    expect(shell.querySelector('.ie-header-actions [data-action="export"]')).toBeNull();
    expect(shell.querySelector('.ie-header-actions [data-action="share-project"]')).toBeNull();
  });

  it('switches selected panel and roving keyboard focus state', () => {
    const shell = buildImageStudioShell();

    expect(selectImageStudioPanel(shell, 'text')).toBe('Text');
    expect(shell.querySelector<HTMLButtonElement>('#ie-tab-text')?.getAttribute('aria-selected')).toBe('true');
    expect(shell.querySelector<HTMLButtonElement>('#ie-tab-text')?.tabIndex).toBe(0);
    expect(shell.querySelector<HTMLElement>('#ie-panel-text')?.hidden).toBe(false);
    expect(shell.querySelector<HTMLElement>('#ie-panel-tools')?.hidden).toBe(true);
    expect(selectImageStudioPanel(shell, 'not-a-panel')).toBeNull();
    expect(shell.querySelector<HTMLElement>('#ie-panel-text')?.hidden).toBe(false);
  });
});
