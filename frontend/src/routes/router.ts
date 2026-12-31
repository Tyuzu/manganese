import { appStore, authSelectors, routeStateActions, routeStateSelectors } from '../state/appState';
import { a as createAnchor, createErrorCard, div, h2 } from '../components/ui/dom';

export type RouteHandler = (params: Record<string, string>) => void | Promise<void>;

export interface RouteDefinition {
  path: string;
  handler: RouteHandler;
  protected?: boolean;
  roles?: string[];
}

export function navigateTo(path: string): void {
  window.dispatchEvent(new CustomEvent('app:navigate', { detail: { path } }));
}

interface RouteRecord extends RouteDefinition {
  pattern: RegExp;
  paramNames: string[];
}

export function createRouter(mountId = 'app') {
  const routes: RouteRecord[] = [];
  let navigationVersion = 0;
  let destroyed = false;
  let loadingOverlay: HTMLElement | null = null;

  const popstateHandler = () => { void handleRoute(); };
  const appNavigateHandler = (event: Event) => {
    const path = (event as CustomEvent<{ path?: unknown }>).detail?.path;
    if (typeof path === 'string') navigate(path);
  };
  const documentClickHandler = (e: MouseEvent) => {
    const target = (e.target as HTMLElement).closest('a[data-link]');
    if (target) {
      e.preventDefault();
      const href = target.getAttribute('href');
      if (href) navigate(href);
    }
  };

  window.addEventListener('popstate', popstateHandler);
  window.addEventListener('app:navigate', appNavigateHandler);
  document.addEventListener('click', documentClickHandler);

  const getMount = () => document.getElementById(mountId);

  function addRoute(route: RouteDefinition): void {
    const paramNames: string[] = [];
    const regexPath = route.path.replace(/:([a-zA-Z0-9_]+)/g, (_, paramName) => {
      paramNames.push(paramName);
      return '([^/]+)';
    });

    routes.push({
      ...route,
      pattern: new RegExp(`^${regexPath}$`),
      paramNames,
    });
  }

  function add(path: string, handler: RouteHandler, protectedRoute = false, roles: string[] = []): void {
    addRoute({ path, handler, protected: protectedRoute, roles });
  }

  function navigate(path: string): void {
    window.history.pushState(null, '', path);
    void handleRoute();
  }

  async function handleRoute(): Promise<void> {
    if (destroyed) return;
    const routeVersion = ++navigationVersion;
    loadingOverlay?.remove();
    loadingOverlay = null;
    const currentPath = window.location.pathname;
    const state = appStore.getState();
    const isAuthenticated = authSelectors.isAuthenticated(state);

    for (const route of routes) {
      const match = currentPath.match(route.pattern);
      if (!match) continue;

      if (isAuthenticated && route.roles && route.roles.length > 0 && !authSelectors.hasAnyRole(state, route.roles)) {
        navigate('/404');
        return;
      }

      const params: Record<string, string> = {};
      route.paramNames.forEach((name, index) => { params[name] = match[index + 1]; });

      const routeKey = route.path;
      const currentRouteState = routeStateSelectors.getRouteState(state, routeKey);
      routeStateActions.set(routeKey, {
        ...currentRouteState,
        lastPath: currentPath,
        params,
        search: window.location.search,
      });

      const app = getMount();
      let routeLoadingOverlay: HTMLElement | null = null;
      try {
        const viewResult = route.handler(params);
        if (viewResult instanceof Promise && app) {
          routeLoadingOverlay = div({ className: 'route-loading-overlay', role: 'presentation' },
            div({
              className: 'route-loading-dialog',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-labelledby': `route-loading-title-${routeVersion}`,
            },
            div({ className: 'route-loading-spinner', 'aria-hidden': 'true' }),
            h2({ className: 'route-loading-title', id: `route-loading-title-${routeVersion}` }, 'Loading editor tools...')
            )
          );
          loadingOverlay = routeLoadingOverlay;
          app.append(routeLoadingOverlay);
          await viewResult;
          if (destroyed || routeVersion !== navigationVersion || window.location.pathname !== currentPath) return;
        }
      } catch (err) {
        if (destroyed || routeVersion !== navigationVersion) return;
        console.error('Failed to load route chunk or handler:', err);
        const mount = getMount();
        if (mount) mount.replaceChildren(createErrorCard('Error', 'Failed to load page component.'));
      } finally {
        routeLoadingOverlay?.remove();
        if (loadingOverlay === routeLoadingOverlay) loadingOverlay = null;
      }
      return;
    }

    const app = getMount();
    if (app) {
      app.replaceChildren(div({ className: 'route-card' },
        h2({ className: 'route-not-found-title' }, '404 - Page Not Found'),
        createAnchor({ href: '/', className: 'route-home-btn', 'data-link': '' }, 'Go Home')
      ));
    }
  }

  function destroy() {
    destroyed = true;
    navigationVersion++;
    window.removeEventListener('popstate', popstateHandler);
    window.removeEventListener('app:navigate', appNavigateHandler);
    document.removeEventListener('click', documentClickHandler);
  }

  return { add, addRoute, navigate, handleRoute, destroy };
}