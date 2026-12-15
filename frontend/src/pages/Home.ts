import '../../css/home.css';
import { cn, div, h1, h2, p, button, uiClasses } from '../components/ui/dom';
import { createFeatureGrid } from './shared';
import { router } from '../main';

export interface PendingMediaUpload {
  file: File;
  route: string;
  createdAt: number;
}

interface DashboardFeature {
  title: string;
  description: string;
  route: string;
  action: string;
}

const DASHBOARD_FEATURES: DashboardFeature[] = [
  {
    title: 'Image Studio',
    description: 'Crop, resize, filter, annotate, and export images in your browser.',
    route: '/images',
    action: 'Open Image Studio',
  },
  {
    title: 'Video Editor',
    description: 'Trim video clips, adjust playback speed, add captions, and export.',
    route: '/videos',
    action: 'Open Video Editor',
  },
  {
    title: 'Document Scanner',
    description: 'Clean up scanned pages, apply perspective correction, and extract text.',
    route: '/scan',
    action: 'Open Scanner',
  },
  {
    title: 'PDF Workspace',
    description: 'Merge, split, sign, and convert PDF files locally with fast controls.',
    route: '/pdf',
    action: 'Open PDF Workspace',
  },
];

let pendingMediaUpload: PendingMediaUpload | null = null;

export function consumePendingMediaUpload(): PendingMediaUpload | null {
  const next = pendingMediaUpload;
  pendingMediaUpload = null;
  return next;
}

function resolveRouteForFile(file: File): string {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(name)) {
    return '/images';
  }

  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|avi|mkv)$/i.test(name)) {
    return '/videos';
  }

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return '/pdf';
  }

  return '/scan';
}

function handleFileSelection(
  file: File | undefined,
  statusEl: HTMLElement,
  inputEl: HTMLInputElement
): void {
  if (!file) return;

  const targetRoute = resolveRouteForFile(file);
  pendingMediaUpload = {
    file,
    route: targetRoute,
    createdAt: Date.now(),
  };

  statusEl.textContent = `Opening "${file.name}" in ${targetRoute}...`;
  inputEl.value = '';
  router.navigate(targetRoute);
}

function createQuickUploadBox(): HTMLElement {
  const statusEl = p(
    { className: 'home-upload-status', 'aria-live': 'polite' },
    'Images -> Image Studio • Videos -> Video Editor • PDFs -> PDF Workspace'
  );

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.className = 'sr-only';
  fileInput.accept =
    'image/*,video/*,application/pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov,.m4v,.pdf';
  fileInput.addEventListener('change', () => {
    handleFileSelection(fileInput.files?.[0], statusEl, fileInput);
  });

  const browseBtn = button(
    {
      type: 'button',
      className: 'fluent-primary-button home-upload-btn',
      events: {
        click: () => fileInput.click(),
      },
    },
    'Choose File'
  );

  const dropZone = div(
    {
      className: 'home-upload-dropzone',
      tabIndex: 0,
      role: 'button',
      'aria-label': 'Upload an image, video, or PDF file to open the matching editor',
      events: {
        click: (event: PointerEvent) => {
          if (event.target !== browseBtn) {
            fileInput.click();
          }
        },
        keydown: (event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            fileInput.click();
          }
        },
        dragover: (event: DragEvent) => {
          event.preventDefault();
          dropZone.classList.add('is-drag-over');
        },
        dragleave: () => {
          dropZone.classList.remove('is-drag-over');
        },
        drop: (event: DragEvent) => {
          event.preventDefault();
          dropZone.classList.remove('is-drag-over');
          handleFileSelection(event.dataTransfer?.files?.[0], statusEl, fileInput);
        },
      },
    },
    p({ className: 'home-upload-title' }, 'Drop a file here or choose one to start editing'),
    p({ className: 'home-upload-hint' }, 'Supports common image, video, and PDF files'),
    browseBtn,
    fileInput,
    statusEl
  );

  return dropZone;
}

export function createHomePage(): HTMLElement {
  const headerSection = div(
    { className: 'fluent-header-section' },
    h1({ className: 'fluent-title' }, 'Online Image, Video & PDF Studio'),
    p(
      { className: 'fluent-subtitle' },
      'Edit photos, trim videos, clean up scans, and manage PDFs in one browser workspace. Upload a file below to jump straight into the right tool.'
    )
  );

  const uploadSection = div(
    { className: 'home-upload-section' },
    createQuickUploadBox()
  );

  const featureSection = div(
    { className: 'fluent-feature-section' },
    h2({ className: 'fluent-section-title' }, 'Tools & Editors'),
    createFeatureGrid(DASHBOARD_FEATURES, (route) => router.navigate(route), 'fluent-feature-grid')
  );

  const seoSection = div(
    { className: 'home-seo-copy' },
    h2({ className: 'fluent-section-title' }, 'Browser Media & Document Workflows'),
    p(
      {},
      'Use Image Studio for cropping, color adjustments, and quick visual exports; Video Editor for timeline trimming, speed changes, and captions; Document Scanner for page cleanup; and PDF Workspace for organizing documents without installing extra desktop software.'
    )
  );

  return div(
    { className: cn(uiClasses.card, 'fluent-page-shell', 'home-page-root') },
    headerSection,
    uploadSection,
    featureSection,
    seoSection
  );
}