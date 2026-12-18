import { describe, expect, it } from 'vitest';
import { buildEditedPdf } from './export';
import type { ScannerPageItem } from './types';

function createPdfLibMock() {
  const sourcePages = [
    { label: 'source-0', rotation: 180, size: { width: 612, height: 792 } },
    { label: 'source-1', rotation: 0, size: { width: 420, height: 595 } },
  ];
  const outputPages: Array<{
    label: string;
    size: { width: number; height: number };
    drawnPage?: { label: string; rotate: number; x: number; y: number };
    drawnImage?: { rotate: number; x: number; y: number };
  }> = [];

  const makePage = (page: typeof sourcePages[number]) => ({
    ...page,
    getRotation: () => ({ angle: page.rotation }),
    getSize: () => page.size,
  });

  const pdfLib = {
    PDFDocument: {
      async load() {
        return {
          getPageCount: () => sourcePages.length,
          getPage: (index: number) => makePage(sourcePages[index]!),
        };
      },
      async create() {
        return {
          async embedPage(page: ReturnType<typeof makePage>) {
            return { width: page.size.width, height: page.size.height, label: page.label };
          },
          async embedPng() {
            return { width: 100, height: 200 };
          },
          async embedJpg() {
            return { width: 100, height: 200 };
          },
          addPage(pageOrSize?: number[]) {
            const page = {
              label: 'blank',
              size: { width: pageOrSize?.[0] ?? 612, height: pageOrSize?.[1] ?? 792 },
              drawPage(embeddedPage: { label: string }, options: { rotate: number; x: number; y: number }) {
                this.drawnPage = { label: embeddedPage.label, ...options };
              },
              drawImage(_image: unknown, options: { rotate: number; x: number; y: number }) {
                this.drawnImage = options;
              },
            };
            outputPages.push(page);
            return page;
          },
          async save() {
            return new Uint8Array([1, 2, 3]);
          },
        };
      },
    },
    degrees: (angle: number) => angle,
  } as unknown as Parameters<typeof buildEditedPdf>[0];

  return { pdfLib, outputPages };
}

describe('buildEditedPdf', () => {
  it('exports pages in editor order and rotates their artwork', async () => {
    const { pdfLib, outputPages } = createPdfLibMock();
    const file = new File(['source'], 'source.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new ArrayBuffer(0),
    });
    const pages: ScannerPageItem[] = [
      { id: 'second', title: 'Page 2', sourcePageIndex: 1, rotation: 90 },
      { id: 'first', title: 'Page 1', sourcePageIndex: 0, rotation: 0 },
      { id: 'blank', title: 'Blank', sourcePageIndex: 1, rotation: 0, isBlank: true },
    ];

    const bytes = await buildEditedPdf(pdfLib, file, 'pdf', pages);

    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(outputPages.map((page) => page.drawnPage?.label ?? 'blank')).toEqual([
      'source-1',
      'source-0',
      'blank',
    ]);
    expect(outputPages[0]?.drawnPage?.rotate).toBe(-90);
    expect(outputPages[0]?.size.width).toBeCloseTo(595);
    expect(outputPages[0]?.size.height).toBeCloseTo(420);
    expect(outputPages[2]?.size).toEqual({ width: 420, height: 595 });
  });

  it('includes the fine deskew angle in rotated page artwork and bounds', async () => {
    const { pdfLib, outputPages } = createPdfLibMock();
    const file = new File(['source'], 'source.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new ArrayBuffer(0),
    });

    await buildEditedPdf(
      pdfLib,
      file,
      'pdf',
      [{ id: 'page', title: 'Page 2', sourcePageIndex: 1, rotation: 0 }],
      1,
    );

    expect(outputPages[0]?.drawnPage?.rotate).toBe(-1);
    expect(outputPages[0]?.size.width).toBeGreaterThan(420);
    expect(outputPages[0]?.size.height).toBeGreaterThan(595);
  });
});
