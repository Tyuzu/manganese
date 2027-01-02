export class BitmapCache {
  private values = new Map<string, ImageBitmap>();

  constructor(private limit = 8) {}

  get(key: string): ImageBitmap | undefined {
    const bitmap = this.values.get(key);
    if (!bitmap) return undefined;

    this.values.delete(key);
    this.values.set(key, bitmap);
    return bitmap;
  }

  set(key: string, bitmap: ImageBitmap): void {
    const previous = this.values.get(key);
    if (previous && previous !== bitmap) previous.close();

    this.values.delete(key);
    this.values.set(key, bitmap);

    while (this.values.size > this.limit) {
      const firstKey = this.values.keys().next().value;
      if (!firstKey) break;

      this.values.get(firstKey)?.close();
      this.values.delete(firstKey);
    }
  }

  clear(): void {
    for (const bitmap of this.values.values()) bitmap.close();
    this.values.clear();
  }
}
