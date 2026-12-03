import { appStore, authActions } from './appState';
import { setupRouter } from './routes';
import { notifyError } from './errorHandling';

export interface DolomiteBootstrapOptions {
  mountId?: string;
  root?: HTMLElement | string | null;
  startPath?: string;
  onReady?: (api: DolomiteAppInstance) => void;
}

export interface DolomiteAppInstance {
  router: ReturnType<typeof setupRouter>;
  navigate: (path: string) => void;
  login: (handle: string, roles?: string[]) => void;
  logout: () => void;
  isAuthenticated: () => boolean;
  mount: (target?: HTMLElement | string | null) => HTMLElement;
  destroy: () => void;
}

const APP_GLOBAL_KEY = '__DOLMITE_APP__';

function ensureAppRoot(mountId: string, root?: HTMLElement | string | null): HTMLElement {
  if (root && typeof root !== 'string') {
    let appRoot = root.querySelector(`#${mountId}`) as HTMLElement | null;
    if (!appRoot) {
      appRoot = document.createElement('div');
      appRoot.id = mountId;
      root.appendChild(appRoot);
    }
    return appRoot;
  }

  const rootElement = typeof root === 'string' ? document.querySelector(root) as HTMLElement | null : null;
  const existingRoot = rootElement ?? document.getElementById(mountId);

  if (existingRoot) {
    return existingRoot;
  }

  const body = document.body ?? document.documentElement;
  const createdRoot = document.createElement('div');
  createdRoot.id = mountId;
  body.appendChild(createdRoot);
  return createdRoot;
}

export function bootstrapDolomite(options: DolomiteBootstrapOptions = {}): DolomiteAppInstance {
  const mountId = options.mountId ?? 'app';
  const appKey = `${APP_GLOBAL_KEY}_${mountId}`;
  const globalWindow = window as unknown as Window & {
    [key: string]: unknown;
    Dolomite?: {
      bootstrap: typeof bootstrapDolomite;
      app: DolomiteAppInstance;
    };
  };

  const existingApp = globalWindow[appKey] as DolomiteAppInstance | undefined;
  if (existingApp) {
    return existingApp;
  }

  ensureAppRoot(mountId, options.root);

  const router = setupRouter(mountId);

  const unauthorizedHandler = () => {
    authActions.logout();
    router.navigate('/login');
  };

  window.addEventListener('auth:unauthorized', unauthorizedHandler);

  const persistenceRecoveryHandler = (event: Event) => {
    const detail = (event as CustomEvent<{ action?: string }>).detail;
    notifyError(new Error(detail?.action === 'reset'
      ? 'Saved state was corrupted and has been reset.'
      : 'Could not save app state. Your latest changes may not persist.'), 'App state recovery');
  };
  window.addEventListener('app:persistence-recovery', persistenceRecoveryHandler);

  const api: DolomiteAppInstance = {
    router,
    navigate: (path: string) => router.navigate(path),
    login: (handle: string, roles: string[] = []) => {
      authActions.login(handle, roles);
      const redirect = new URL(window.location.href).searchParams.get('redirect');
      if (redirect) {
        router.navigate(decodeURIComponent(redirect));
        return;
      }
      router.handleRoute();
    },
    logout: () => {
      authActions.logout();
      router.navigate('/login');
    },
    isAuthenticated: () => {
      const state = appStore.getState();
      return state.isAuthenticated;
    },
    mount: (target) => ensureAppRoot(mountId, target),
    destroy: () => {
      window.removeEventListener('auth:unauthorized', unauthorizedHandler);
      window.removeEventListener('app:persistence-recovery', persistenceRecoveryHandler);
      router.destroy();
    },
  };

  globalWindow[appKey] = api;
  globalWindow.Dolomite = {
    ...(globalWindow.Dolomite ?? {}),
    bootstrap: bootstrapDolomite,
    app: api,
  };

  if (options.startPath && window.location.pathname === '/') {
    window.history.pushState(null, '', options.startPath);
  }

  void router.handleRoute();
  options.onReady?.(api);

  return api;
}

export default bootstrapDolomite;
