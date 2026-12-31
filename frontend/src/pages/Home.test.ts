import { describe, expect, it } from 'vitest';
import { createHomePage } from './Home';

describe('dashboard entry screen', () => {
  it('presents a single accessible upload action and concise dashboard heading', () => {
    const page = createHomePage();
    const dropZone = page.querySelector<HTMLElement>('.home-upload-dropzone')!;
    const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;

    expect(page.querySelector('.fluent-title')?.textContent).toBe('Your creative workspace');
    expect(dropZone.getAttribute('role')).toBe('group');
    expect(dropZone.querySelectorAll('button')).toHaveLength(1);
    expect(input.getAttribute('aria-hidden')).toBe('true');
    expect(input.tabIndex).toBe(-1);
  });
});
