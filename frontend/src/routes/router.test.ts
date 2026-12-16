import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore, authActions } from '../state/appState';
import { createRouter } from './router';

describe('route protection and redirects', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
  });

  it('redirects authenticated users with missing roles to 404', async () => {
    authActions.login('guest', ['guest']);
    window.history.replaceState(null, '', '/videos');
    const router = createRouter();
    const handler = vi.fn();
    router.addRoute({ path: '/videos', protected: true, roles: ['admin'], handler });

    await router.handleRoute();

    expect(window.location.pathname).toBe('/404');
    expect(handler).not.toHaveBeenCalled();
  });

  it('allows an authorized route and invokes its handler', async () => {
    authActions.login('admin', ['admin', 'user']);
    window.history.replaceState(null, '', '/pdf');
    const router = createRouter();
    const handler = vi.fn();
    router.addRoute({ path: '/pdf', protected: true, roles: ['user'], handler });

    await router.handleRoute();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(appStore.getState().routeState['/pdf'].lastPath).toBe('/pdf');
  });

  it('allows guests to access routes without login', async () => {
    authActions.logout();
    window.history.replaceState(null, '', '/images?filter=blur');
    const router = createRouter();
    const handler = vi.fn();
    router.addRoute({ path: '/images', protected: true, roles: ['user', 'admin'], handler });

    await router.handleRoute();

    expect(window.location.pathname).toBe('/images');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('shows route loading as an overlay without replacing the mounted shell', async () => {
    authActions.logout();
    window.history.replaceState(null, '', '/images');
    document.getElementById('app')!.innerHTML = '<header>Existing shell</header>';
    const router = createRouter();
    let resolveHandler!: () => void;
    router.addRoute({
      path: '/images',
      handler: () => new Promise<void>((resolve) => { resolveHandler = resolve; }),
    });

    const pendingRoute = router.handleRoute();

    expect(document.querySelector('#app header')?.textContent).toBe('Existing shell');
    expect(document.querySelector('.route-loading-overlay')).not.toBeNull();
    expect(document.querySelector('.route-loading-dialog')?.textContent).toContain('Loading editor tools...');

    resolveHandler();
    await pendingRoute;

    expect(document.querySelector('.route-loading-overlay')).toBeNull();
    expect(document.querySelector('#app header')?.textContent).toBe('Existing shell');
  });
});
