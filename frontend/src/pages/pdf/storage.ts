import type { ScannerPageItem, ScanPreset } from './types';

const DB_NAME = 'pixellete-pdf-workspace';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const CURRENT_PROJECT_KEY = 'current';

export interface SavedPdfWorkspace {
  sourceFile: Blob;
  fileName: string;
  fileType: 'pdf' | 'image';
  sourceMimeType: string;
  pages: ScannerPageItem[];
  selectedPageIndex: number;
  brightness: number;
  contrast: number;
  grayscale: number;
  scanPreset: ScanPreset;
  deskewAngle: number;
  zoomLevel: number;
  ocrEnabled: boolean;
  ocrLanguage: string;
  extractedText: string;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open PDF workspace storage.'));
  });
}

export async function savePdfWorkspace(snapshot: SavedPdfWorkspace): Promise<void> {
  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(snapshot, CURRENT_PROJECT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not save PDF workspace.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('PDF workspace save was aborted.'));
    });
  } finally {
    database.close();
  }
}

export async function loadPdfWorkspace(): Promise<SavedPdfWorkspace | null> {
  const database = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(CURRENT_PROJECT_KEY);
      request.onsuccess = () => resolve((request.result as SavedPdfWorkspace | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Could not load saved PDF workspace.'));
    });
  } finally {
    database.close();
  }
}
