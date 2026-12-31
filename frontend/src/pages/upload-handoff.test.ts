import { beforeEach, describe, expect, it } from 'vitest';
import {
  consumePendingMediaUpload,
  hasPendingMediaUpload,
  setPendingMediaUpload,
} from './upload-handoff';

describe('pending media upload handoff', () => {
  beforeEach(() => {
    consumePendingMediaUpload('/images');
    consumePendingMediaUpload('/videos');
    consumePendingMediaUpload('/pdf');
    consumePendingMediaUpload('/scan');
  });

  it('delivers the selected file once to its matching editor route', () => {
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    const upload = { file, route: '/images', createdAt: Date.now() };

    setPendingMediaUpload(upload);

    expect(hasPendingMediaUpload('/images')).toBe(true);
    expect(consumePendingMediaUpload('/images')).toBe(upload);
    expect(hasPendingMediaUpload('/images')).toBe(false);
    expect(consumePendingMediaUpload('/images')).toBeNull();
  });

  it('does not deliver a file to a different editor route', () => {
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    setPendingMediaUpload({ file, route: '/videos', createdAt: Date.now() });

    expect(consumePendingMediaUpload('/images')).toBeNull();
    expect(consumePendingMediaUpload('/videos')).toBeNull();
  });
});
