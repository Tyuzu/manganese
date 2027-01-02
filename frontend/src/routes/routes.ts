import { createRouter, type RouteDefinition } from './router';
import { hasPendingMediaUpload, setPendingMediaUpload } from '../pages/upload-handoff';
import { hasRememberedActiveProject } from '../pages/image-studio/active-project';

interface PageRouteDefinition extends Omit<RouteDefinition, 'handler'> {
  handler: () => Promise<HTMLElement> | HTMLElement;
  layout?: boolean | (() => boolean);
}

export function setupRouter(mountId = 'app') {
  const router = createRouter(mountId);
  const app = document.getElementById(mountId)!;
  let appShell: HTMLElement | null = null;

  const ensureAppShell = async () => {
    if (!appShell || !app.contains(appShell)) {
      if (appShell) {
        const unsubscribe = (appShell as any).__unsubscribe as (() => void) | undefined;
        unsubscribe?.();
      }
      const { renderLayout } = await import('../components/layout/AppLayout');
      appShell = renderLayout();
      app.replaceChildren(appShell);
    }
    return appShell;
  };

  const wrap = async (el: HTMLElement, useLayout: boolean) => {
    if (!useLayout) {
      if (appShell) {
        const unsubscribe = (appShell as any).__unsubscribe as (() => void) | undefined;
        unsubscribe?.();
        appShell = null;
      }
      app.replaceChildren(el);
      return;
    }

    const shell = await ensureAppShell();
    const { renderPageIntoLayout } = await import('../components/layout/AppLayout');
    renderPageIntoLayout(shell, el);
  };

  const registerPageRoute = ({ path, handler, layout = true, protected: protectedRoute = false, roles = [] }: PageRouteDefinition) => {
    router.addRoute({
      path,
      protected: protectedRoute,
      roles,
      handler: async () => {
        const useLayout = typeof layout === 'function' ? layout() : layout;
        const pageElement = await handler();
        await wrap(pageElement, useLayout);
      },
    });
  };

  registerPageRoute({
    path: '/',
    handler: async () => {
      const { createHomePage } = await import('../pages/Home');
      return createHomePage();
    },
    protected: true,
    roles: ['user', 'admin'],
  });

  registerPageRoute({
    path: '/images',
    handler: async () => {
      if (hasPendingMediaUpload('/images') || hasRememberedActiveProject()) {
        const { createImageEditorPage } = await import('../pages/ImageStudio');
        return createImageEditorPage();
      }

      const { createMediaEntryPage } = await import('../pages/MediaEntry');
      return createMediaEntryPage({
        route: '/images',
        title: 'Start with an image',
        description: 'Choose an image or take a photo to open the editing tools. Your media stays on this device.',
        accept: 'image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.avif',
        fileLabel: 'Image',
        supportsCamera: 'photo',
        onFileSelected: (file) => {
          setPendingMediaUpload({ file, route: '/images', createdAt: Date.now() });
          router.navigate('/images');
        },
      });
    },
    protected: true,
    roles: ['user', 'admin'],
  });

  registerPageRoute({
    path: '/videos',
    handler: async () => {
      if (!hasPendingMediaUpload('/videos')) {
        const { hasSavedEditorProject } = await import('../pages/video-editor/project-io');
        if (await hasSavedEditorProject()) {
          const { createVideoEditorPage } = await import('../pages/VideoEditor');
          return createVideoEditorPage();
        }

        const { createMediaEntryPage } = await import('../pages/MediaEntry');
        return createMediaEntryPage({
          route: '/videos',
          title: 'Start with a video',
          description: 'Choose a video or record a new clip to open the video editor.',
          accept: 'video/*,.mp4,.webm,.mov,.m4v,.ogv,.avi,.mkv',
          fileLabel: 'Video',
          supportsCamera: 'video',
          onFileSelected: (file) => {
            setPendingMediaUpload({ file, route: '/videos', createdAt: Date.now() });
            router.navigate('/videos');
          },
        });
      }

      const { createVideoEditorPage } = await import('../pages/VideoEditor');
      return createVideoEditorPage();
    },
    protected: true,
    roles: ['user', 'admin'],
  });

  registerPageRoute({
    path: '/scan',
    handler: async () => {
      if (!hasPendingMediaUpload('/scan')) {
        const { createMediaEntryPage } = await import('../pages/MediaEntry');
        return createMediaEntryPage({
          route: '/scan',
          title: 'Start a scan',
          description: 'Upload an image or use your device camera to capture a page for scanning.',
          accept: 'image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.avif',
          fileLabel: 'Image',
          supportsCamera: 'photo',
          onFileSelected: (file) => {
            setPendingMediaUpload({ file, route: '/scan', createdAt: Date.now() });
            router.navigate('/scan');
          },
        });
      }

      const { createScanPage } = await import('../pages/ScanCapture');
      return createScanPage();
    },
    protected: true,
    roles: ['user', 'admin'],
  });

  registerPageRoute({
    path: '/pdf',
    handler: async () => {
      if (!hasPendingMediaUpload('/pdf')) {
        const { createMediaEntryPage } = await import('../pages/MediaEntry');
        return createMediaEntryPage({
          route: '/pdf',
          title: 'Open a PDF',
          description: 'Choose a PDF to open the document workspace. Your file stays on this device.',
          accept: 'application/pdf,.pdf',
          fileLabel: 'PDF',
          onFileSelected: (file) => {
            setPendingMediaUpload({ file, route: '/pdf', createdAt: Date.now() });
            router.navigate('/pdf');
          },
        });
      }

      const { createPdfScannerPage } = await import('../pages/PdfWorkspace');
      return createPdfScannerPage();
    },
    protected: true,
    roles: ['user', 'admin'],
  });

  registerPageRoute({
    path: '/login',
    handler: async () => {
      const { createLoginPage } = await import('../pages/Login');
      return createLoginPage();
    },
  });

  registerPageRoute({
    path: '/404',
    handler: async () => {
      const { createNotFoundPage } = await import('../pages/NotFound');
      return createNotFoundPage();
    },
  });

  return router;
}
