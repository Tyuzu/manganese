import { appStore, authSelectors, routeStateActions, routeStateSelectors } from '../appState';
import { a as createAnchor, createErrorCard, div, h2 } from '../components/ui/dom';
import "../../css/router.css";

export type RouteHandler = (params: Record<string, string>) => void | Promise<void>;

export interface RouteDefinition {
  path: string;
  handler: RouteHandler;
  protected?: boolean;
  roles?: string[];
}

interface RouteRecord extends RouteDefinition {
  pattern: RegExp;
  paramNames: string[];
}

export function createRouter(mountId = 'app') {
  const routes: RouteRecord[] = [];
  let navigationVersion = 0;
  let destroyed = false;

  const popstateHandler = () => { void handleRoute(); };
  const documentClickHandler = (e: MouseEvent) => {
    const target = (e.target as HTMLElement).closest('a[data-link]');
    if (target) {
      e.preventDefault();
      const href = target.getAttribute('href');
      if (href) navigate(href);
    }
  };

  window.addEventListener('popstate', popstateHandler);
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
    const currentPath = window.location.pathname;
    const state = appStore.getState();
    const isAuthenticated = authSelectors.isAuthenticated(state);

    for (const route of routes) {
      const match = currentPath.match(route.pattern);
      if (!match) continue;

      if (route.protected && !isAuthenticated) {
        const encoded = encodeURIComponent(currentPath + window.location.search);
        navigate(`/login?redirect=${encoded}`);
        return;
      }

      if (route.roles && route.roles.length > 0 && !authSelectors.hasAnyRole(state, route.roles)) {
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
      try {
        const viewResult = route.handler(params);
        if (viewResult instanceof Promise && app) {
          app.replaceChildren(div({ className: 'route-card route-skeleton' },
            div({ className: 'route-skeleton-bar' }),
            div({ className: 'route-skeleton-bar is-short' }),
            h2({ className: 'route-loading-title' }, 'Loading module...')
          ));
          await viewResult;
          if (destroyed || routeVersion !== navigationVersion || window.location.pathname !== currentPath) return;
        }
      } catch (err) {
        if (destroyed || routeVersion !== navigationVersion) return;
        console.error('Failed to load route chunk or handler:', err);
        const mount = getMount();
        if (mount) mount.replaceChildren(createErrorCard('Error', 'Failed to load page component.'));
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
    document.removeEventListener('click', documentClickHandler);
  }

  return { add, addRoute, navigate, handleRoute, destroy };
}