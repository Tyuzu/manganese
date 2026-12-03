import '../css/style.css';
import { bootstrapDolomite } from './export';

if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      const notifyUpdate = () => {
        window.dispatchEvent(new CustomEvent('app:service-worker-update', { detail: registration }));
      };
      if (registration.waiting) notifyUpdate();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate();
        });
      });
    }).catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}

const dolomiteApp = bootstrapDolomite();

export const router = dolomiteApp.router;
export default dolomiteApp;