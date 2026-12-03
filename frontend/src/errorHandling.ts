import { globalToast } from './components/ui/notifications';

export type AppErrorSource = 'api' | 'route' | 'persistence' | 'page';

export class AppError extends Error {
  status?: number;
  code?: string;
  requestId?: string;
  source: AppErrorSource;

  constructor(message: string, options: { status?: number; code?: string; requestId?: string; source?: AppErrorSource } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.source = options.source ?? 'page';
  }
}

export function notifyError(error: unknown, fallback = 'Something went wrong') {
  const appError = error instanceof AppError
    ? error
    : new AppError(error instanceof Error && error.message ? error.message : fallback, { source: 'page' });

  globalToast.show({
    message: appError.requestId ? `${appError.message} (${appError.requestId})` : appError.message,
    variant: 'error',
    durationMs: 5000,
  });

  window.dispatchEvent(new CustomEvent('app:error', { detail: appError }));
  return appError;
}

export function notifySuccess(message: string) {
  globalToast.show({ message, variant: 'success' });
}
