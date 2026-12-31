export interface PendingMediaUpload {
  file: File;
  route: string;
  createdAt: number;
}

let pendingMediaUpload: PendingMediaUpload | null = null;

export function setPendingMediaUpload(upload: PendingMediaUpload): void {
  pendingMediaUpload = upload;
}

export function hasPendingMediaUpload(route: string): boolean {
  return pendingMediaUpload?.route === route;
}

export function consumePendingMediaUpload(route: string): PendingMediaUpload | null {
  const pending = pendingMediaUpload;
  pendingMediaUpload = null;
  return pending?.route === route ? pending : null;
}
