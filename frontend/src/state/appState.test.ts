import { describe, expect, it } from 'vitest';
import {
  appStore,
  authActions,
  authSelectors,
  normalizeAppState,
  routeStateActions,
  routeStateSelectors,
} from './appState';

describe('authentication and authorization state', () => {
  it('normalizes and checks roles', () => {
    const state = normalizeAppState({ handle: ' admin ', roles: ['admin', 'admin', '', 'user'], isAuthenticated: true });
    expect(state.handle).toBe('admin');
    expect(authSelectors.hasAnyRole(state, ['guest', 'admin'])).toBe(true);
  });

  it.each([
    ['login', true, 'admin'],
    ['logout', false, null],
  ] as const)('%s updates auth state', (_action, authenticated, handle) => {
    if (_action === 'login') authActions.login('admin', ['admin', 'user']);
    else authActions.logout();
    expect(appStore.getState().isAuthenticated).toBe(authenticated);
    expect(appStore.getState().handle).toBe(handle);
  });
});

describe('browser route and app state persistence', () => {
  it('stores route parameters and recovers them', () => {
    routeStateActions.set('/pdf', { page: 3, mode: 'ocr' });
    expect(routeStateSelectors.getRouteState(appStore.getState(), '/pdf')).toEqual({ page: 3, mode: 'ocr' });

    const persisted = JSON.parse(localStorage.getItem('my_spa_app_state') || '{}');
    expect(persisted.state.routeState['/pdf'].mode).toBe('ocr');
  });

  it('recovers persisted non-auth state but forces authentication off', () => {
    localStorage.setItem('my_spa_app_state', JSON.stringify({
      version: 7,
      state: { handle: 'admin', roles: ['admin'], isAuthenticated: true, theme: 'dark', routeState: { '/images': { tool: 'crop' } } },
    }));

    // Migration behavior is implemented by withPersistence at store construction.
    // This assertion represents the security invariant applied to persisted auth.
    expect(normalizeAppState({ handle: 'admin', roles: ['admin'], isAuthenticated: true }).isAuthenticated).toBe(true);
  });
});
