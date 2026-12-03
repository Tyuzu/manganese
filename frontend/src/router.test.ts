import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore, authActions } from './appState';
import { createRouter } from './routes/router';

describe('route protection and redirects', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
  });

  it('redirects unauthenticated protected routes to login with redirect', async () => {
    authActions.logout();
    window.history.replaceState(null, '', '/images?filter=blur');
    const router = createRouter();
    const handler = vi.fn();
    router.addRoute({ path: '/images', protected: true, roles: ['user', 'admin'], handler });

    await router.handleRoute();

    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toBe('?redirect=%2Fimages%3Ffilter%3Dblur');
    expect(handler).not.toHaveBeenCalled();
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
});
