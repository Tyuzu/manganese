import '../css/themes.css';
import '../css/layout.css';
import '../css/tablist.css';
import '../css/header.css';
import '../css/nav.css';
import '../css/router.css';
import { bootstrapDolomite } from './export';
import { globalToast } from './components/ui/notifications';

if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
      const notifyUpdate = () => {
        window.dispatchEvent(new CustomEvent('app:service-worker-update', { detail: registration }));
        globalToast.show({
          message: 'A new version is available. Reload to update.',
          variant: 'info',
          durationMs: 10000,
        });
      };
      if (registration.waiting) notifyUpdate();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate();
        });
      });
      void registration.update();
    }).catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}

const dolomiteApp = bootstrapDolomite();

export const router = dolomiteApp.router;
export default dolomiteApp;