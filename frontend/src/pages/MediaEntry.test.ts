import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMediaEntryPage } from './MediaEntry';

describe('media entry screens', () => {
  afterEach(async () => {
    document.body.innerHTML = '<div id="app"></div>';
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.restoreAllMocks();
  });

  it('accepts a supported file and invokes the matching handoff', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const onFileSelected = vi.fn();
    const page = createMediaEntryPage({
      route: '/videos',
      title: 'Start with a video',
      description: 'Choose or record a clip.',
      accept: 'video/*',
      fileLabel: 'Video',
      supportsCamera: 'video',
      onFileSelected,
    });
    document.body.append(page);

    const file = new File(['video'], 'clip.webm', { type: 'video/webm' });
    const input = page.querySelector<HTMLInputElement>('.image-upload-input')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));

    expect(onFileSelected).toHaveBeenCalledWith(file);
    expect(page.querySelector('.image-upload-status')?.textContent).toBe('Loading tools…');
  });

  it('offers camera capture for scans but not for PDF uploads', () => {
    const makeEntry = (route: '/scan' | '/pdf', supportsCamera?: 'photo') => createMediaEntryPage({
      route,
      title: route === '/scan' ? 'Start a scan' : 'Open a PDF',
      description: 'Select a file.',
      accept: route === '/scan' ? 'image/*' : '.pdf',
      fileLabel: route === '/scan' ? 'Image' : 'PDF',
      supportsCamera,
      onFileSelected: vi.fn(),
    });

    const scanPage = makeEntry('/scan', 'photo');
    const pdfPage = makeEntry('/pdf');

    expect(scanPage.querySelector('.media-entry-camera-open')?.textContent).toBe('Use camera');
    expect(pdfPage.querySelector('.media-entry-camera-actions')).toBeNull();
  });

  it('rejects a file that does not match the selected tool', () => {
    const onFileSelected = vi.fn();
    const page = createMediaEntryPage({
      route: '/pdf',
      title: 'Open a PDF',
      description: 'Choose a PDF.',
      accept: '.pdf',
      fileLabel: 'PDF',
      onFileSelected,
    });

    const input = page.querySelector<HTMLInputElement>('.image-upload-input')!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })],
    });
    input.dispatchEvent(new Event('change'));

    expect(onFileSelected).not.toHaveBeenCalled();
    expect(page.querySelector('.image-upload-status')?.textContent).toContain('supported pdf file');
  });
});
