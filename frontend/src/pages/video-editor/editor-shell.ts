import { createEditorTabNav } from '../shared';
import type { VideoTab } from './types';

export type VideoEditorTabConfig = {
  id: VideoTab;
  label: string;
};

export type VideoUploadDropzoneOptions = {
  videoContainer: HTMLElement;
  onFileSelected: (event: Event) => void;
  onVideoDropped: (file: File) => void;
  onInvalidFile?: (file: File, reason: string) => void;
  maxSizeMB?: number;
};

const VIDEO_SVG_NS = 'http://www.w3.org/2000/svg';
const CAMERA_ICON_PATH =
  'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z';

function createCameraIcon(): SVGSVGElement {
  const svg = document.createElementNS(VIDEO_SVG_NS, 'svg');
  svg.setAttribute('class', 'dropzone-icon-svg');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(VIDEO_SVG_NS, 'path');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('stroke-width', '1.5');
  path.setAttribute('d', CAMERA_ICON_PATH);

  svg.append(path);
  return svg;
}

export function createVideoFileInput(onFileSelected: (event: Event) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg,.mp4,.webm,.mov,.m4v,.ogv';
  input.className = 'sr-only';
  input.onchange = onFileSelected;
  return input;
}

export function createVideoUploadDropzone({
  videoContainer,
  onFileSelected,
  onVideoDropped,
  onInvalidFile,
  maxSizeMB,
}: VideoUploadDropzoneOptions) {
  const fileInput = createVideoFileInput(onFileSelected);

  const iconWrapper = document.createElement('div');
  iconWrapper.className = 'dropzone-icon-wrapper';
  iconWrapper.append(createCameraIcon());

  const titleP = document.createElement('p');
  titleP.className = 'dropzone-title';
  titleP.textContent = 'Drop a video clip here, or click to browse';

  const subtitleP = document.createElement('p');
  subtitleP.className = 'dropzone-subtitle';
  subtitleP.textContent = maxSizeMB
    ? `MP4, WebM, MOV · Up to ${maxSizeMB} MB`
    : 'MP4, WebM, MOV and browser-supported video formats';

  const statusP = document.createElement('p');
  statusP.className = 'dropzone-status';
  statusP.setAttribute('role', 'status');
  statusP.setAttribute('aria-live', 'polite');

  const openFilePicker = () => {
    fileInput.value = '';
    const pickerInput = fileInput as HTMLInputElement & { showPicker?: () => void };

    try {
      if (typeof pickerInput.showPicker === 'function') {
        pickerInput.showPicker();
      } else {
        pickerInput.click();
      }
    } catch {
      pickerInput.click();
    }
  };

  const browseBtn = document.createElement('button');
  browseBtn.type = 'button';
  browseBtn.className = 'dropzone-browse-btn';
  browseBtn.textContent = 'Choose video file';
  browseBtn.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    openFilePicker();
  };

  const emptyState = document.createElement('div');
  emptyState.className = 'video-dropzone';
  emptyState.tabIndex = 0;
  emptyState.setAttribute('role', 'button');
  emptyState.setAttribute(
    'aria-label',
    'Upload video clip. Drop a file here or press Enter to choose a file.',
  );
  emptyState.append(iconWrapper, titleP, subtitleP, browseBtn, statusP);

  emptyState.onclick = (event) => {
    event.preventDefault();
    openFilePicker();
  };
  emptyState.onkeydown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openFilePicker();
    }
  };

  videoContainer.append(fileInput, emptyState);

  const setFeedback = (message: string, isError = false) => {
    statusP.textContent = message;
    statusP.classList.toggle('is-error', isError);
  };

  const validateAndAccept = (file: File) => {
    const looksLikeVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);

    if (!looksLikeVideo) {
      const reason = `"${file.name}" isn't a supported video file.`;
      setFeedback(reason, true);
      onInvalidFile?.(file, reason);
      return;
    }

    if (maxSizeMB && file.size > maxSizeMB * 1024 * 1024) {
      const reason = `"${file.name}" exceeds the ${maxSizeMB} MB limit.`;
      setFeedback(reason, true);
      onInvalidFile?.(file, reason);
      return;
    }

    setFeedback(`Loading "${file.name}"…`, false);
    onVideoDropped(file);
  };

  let dragDepth = 0;

  videoContainer.ondragenter = (event: DragEvent) => {
    event.preventDefault();
    dragDepth += 1;
    videoContainer.classList.add('video-dropzone-drag-over');
    setFeedback('Release to import video clip');
  };

  videoContainer.ondragover = (event: DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  videoContainer.ondragleave = () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      videoContainer.classList.remove('video-dropzone-drag-over');
      setFeedback('');
    }
  };

  videoContainer.ondrop = (event: DragEvent) => {
    event.preventDefault();
    dragDepth = 0;
    videoContainer.classList.remove('video-dropzone-drag-over');

    const file = event.dataTransfer?.files?.[0];
    if (!file) return;

    validateAndAccept(file);
  };

  return {
    fileInput,
    emptyState,
    setFeedback,
    destroy: () => {
      emptyState.remove();
      fileInput.remove();
    },
  };
}

export function createVideoEditorTabBar({
  tabs,
  activeTab,
  onTabChange,
}: {
  tabs: VideoEditorTabConfig[];
  activeTab: VideoTab;
  onTabChange: (tabId: VideoTab) => void;
}) {
  return createEditorTabNav(tabs, activeTab, onTabChange, {
    activeClassName: 'tab-item active',
    inactiveClassName: 'tab-item inactive',
    containerClassName: 'editor-tablist',
  });
}

export function createTimelineTrackShell({
  timelineRuler,
  timelineTrackArea,
  ariaLabel = 'Video timeline tracks',
}: {
  timelineRuler: HTMLElement;
  timelineTrackArea: HTMLElement;
  ariaLabel?: string;
}) {
  const shell = document.createElement('div');
  shell.className = 'timeline-track-shell';
  shell.setAttribute('role', 'region');
  shell.setAttribute('aria-label', ariaLabel);
  shell.append(timelineRuler, timelineTrackArea);
  return shell;
}