import '../../css/image-upload.css';

export type MediaEntryRoute = '/images' | '/videos' | '/pdf' | '/scan';

export interface MediaEntryOptions {
  route: MediaEntryRoute;
  title: string;
  description: string;
  accept: string;
  fileLabel: string;
  supportsCamera?: 'photo' | 'video';
  onFileSelected: (file: File) => void;
}

const EXTENSIONS: Record<MediaEntryRoute, RegExp> = {
  '/images': /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i,
  '/videos': /\.(mp4|webm|mov|m4v|ogv|avi|mkv)$/i,
  '/pdf': /\.pdf$/i,
  '/scan': /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i,
};

function mediaTypeMatches(route: MediaEntryRoute, file: File): boolean {
  if (route === '/images' || route === '/scan') return file.type.startsWith('image/') || EXTENSIONS[route].test(file.name);
  if (route === '/videos') return file.type.startsWith('video/') || EXTENSIONS[route].test(file.name);
  return file.type === 'application/pdf' || EXTENSIONS[route].test(file.name);
}

function supportedRecordingType(): string {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

export function createMediaEntryPage({
  route,
  title,
  description,
  accept,
  fileLabel,
  supportsCamera,
  onFileSelected,
}: MediaEntryOptions): HTMLElement {
  const mediaName = fileLabel.toLowerCase();
  const article = mediaName === 'image' ? 'an' : 'a';
  const pluralName = fileLabel === 'PDF' ? 'PDFs' : `${mediaName}s`;
  const page = document.createElement('div');
  page.className = 'image-upload-page';

  const card = document.createElement('section');
  card.className = 'image-upload-card';
  card.setAttribute('aria-labelledby', 'media-entry-title');

  const brand = document.createElement('p');
  brand.className = 'image-upload-brand';
  brand.textContent = 'PICSLATE';

  const heading = document.createElement('h1');
  heading.id = 'media-entry-title';
  heading.textContent = title;

  const help = document.createElement('p');
  help.className = 'image-upload-description';
  help.textContent = description;

  const input = document.createElement('input');
  input.className = 'image-upload-input';
  input.type = 'file';
  input.accept = accept;
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;

  const dropZone = document.createElement('div');
  dropZone.className = 'image-upload-dropzone';
  dropZone.tabIndex = 0;
  dropZone.setAttribute('role', 'button');
  dropZone.setAttribute('aria-label', `Choose or drop ${article} ${mediaName} file`);
  dropZone.setAttribute('aria-describedby', 'media-entry-status');

  const icon = document.createElement('span');
  icon.className = 'image-upload-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = route === '/pdf' ? '▤' : route === '/videos' ? '▶' : route === '/scan' ? '⌗' : '▧';

  const dropTitle = document.createElement('strong');
  dropTitle.textContent = `Drop ${pluralName} here`;

  const dropHint = document.createElement('span');
  dropHint.textContent = 'or browse files on your device';

  const chooseLabel = document.createElement('span');
  chooseLabel.className = 'image-upload-cta';
  chooseLabel.textContent = `Choose ${fileLabel}`;

  const status = document.createElement('p');
  status.className = 'image-upload-status';
  status.id = 'media-entry-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const camera = document.createElement('section');
  camera.className = 'media-entry-camera';
  camera.hidden = true;
  camera.setAttribute('aria-label', supportsCamera === 'video' ? 'Video recording' : 'Camera preview');

  const preview = document.createElement('video');
  preview.className = 'media-entry-preview';
  preview.autoplay = true;
  preview.muted = true;
  preview.playsInline = true;
  preview.setAttribute('playsinline', '');
  preview.hidden = true;

  const cameraActions = document.createElement('div');
  cameraActions.className = 'media-entry-camera-actions';

  const cameraButton = document.createElement('button');
  cameraButton.className = 'image-upload-button media-entry-camera-open';
  cameraButton.type = 'button';
  cameraButton.textContent = supportsCamera === 'video' ? 'Open camera' : route === '/scan' ? 'Use camera' : 'Take a photo';
  cameraButton.setAttribute('aria-label', supportsCamera === 'video' ? 'Open camera to record a video' : 'Open camera to take a photo');

  const captureButton = document.createElement('button');
  captureButton.className = 'image-upload-button media-entry-secondary';
  captureButton.type = 'button';
  captureButton.hidden = true;
  captureButton.setAttribute('aria-pressed', 'false');

  const cancelCameraButton = document.createElement('button');
  cancelCameraButton.className = 'media-entry-cancel';
  cancelCameraButton.type = 'button';
  cancelCameraButton.textContent = 'Cancel camera';
  cancelCameraButton.hidden = true;

  const stopCamera = () => {
    cameraRequestVersion += 1;
    discardRecording = true;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    recorder = null;
    if (mediaStream) mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
    preview.pause();
    preview.srcObject = null;
    preview.hidden = true;
    camera.hidden = true;
    cameraButton.disabled = false;
    cameraButton.hidden = false;
    captureButton.hidden = true;
    captureButton.disabled = false;
    captureButton.setAttribute('aria-pressed', 'false');
    captureButton.classList.remove('is-recording');
    cancelCameraButton.hidden = true;
    dropZone.hidden = false;
    if (!disposed) cameraButton.focus();
  };

  let mediaStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let discardRecording = false;
  let cameraRequestVersion = 0;
  let disposed = false;
  let wasConnected = false;
  let isSubmitting = false;

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    stopCamera();
    pageObserver.disconnect();
  };

  const pageObserver = new MutationObserver(() => {
    if (page.isConnected) wasConnected = true;
    else if (wasConnected) cleanup();
  });
  pageObserver.observe(document, { childList: true, subtree: true });

  const submitFile = (file?: File) => {
    if (!file || isSubmitting || disposed) return;
    if (!mediaTypeMatches(route, file)) {
      status.textContent = `Please choose a supported ${mediaName} file.`;
      return;
    }

    isSubmitting = true;
    status.textContent = 'Loading tools…';
    dropZone.setAttribute('aria-disabled', 'true');
    dropZone.tabIndex = -1;
    cameraButton.disabled = true;
    stopCamera();
    onFileSelected(file);
  };

  input.addEventListener('change', () => {
    submitFile(input.files?.[0]);
    input.value = '';
  });

  dropZone.addEventListener('click', () => {
    if (!isSubmitting) input.click();
  });
  dropZone.addEventListener('keydown', (event) => {
    if (event.target === dropZone && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      input.click();
    }
  });
  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.classList.add('is-dragging');
  });
  dropZone.addEventListener('dragleave', (event) => {
    if (!dropZone.contains(event.relatedTarget as Node | null)) dropZone.classList.remove('is-dragging');
  });
  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('is-dragging');
    submitFile(event.dataTransfer?.files[0]);
  });

  const showCameraError = (error: unknown) => {
    const name = (error as DOMException)?.name;
    status.textContent = name === 'NotAllowedError' || name === 'SecurityError'
      ? 'Camera permission was blocked. Allow camera access in your browser’s site settings, then try again.'
      : name === 'NotFoundError'
        ? 'No camera was found on this device.'
        : error instanceof Error
          ? error.message
          : 'Unable to open the camera.';
    stopCamera();
  };

  const takePhoto = async () => {
    if (!mediaStream || !preview.videoWidth || !preview.videoHeight) {
      status.textContent = 'Camera is not ready yet.';
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = preview.videoWidth;
    canvas.height = preview.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      status.textContent = 'Unable to capture an image from the camera.';
      return;
    }
    context.drawImage(preview, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) {
      status.textContent = 'Unable to create the captured image.';
      return;
    }
    submitFile(new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' }));
  };

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Camera access is not available in this browser. You can still choose an existing file.';
      return;
    }
    if (!window.isSecureContext) {
      status.textContent = 'Camera access requires HTTPS or localhost. You can still choose an existing file.';
      return;
    }
    const requestVersion = ++cameraRequestVersion;
    try {
      cameraButton.disabled = true;
      status.textContent = 'Opening camera…';
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: supportsCamera === 'video',
      });
      if (disposed || requestVersion !== cameraRequestVersion) {
        mediaStream.getTracks().forEach((track) => track.stop());
        mediaStream = null;
        return;
      }
      preview.srcObject = mediaStream;
      preview.hidden = false;
      camera.hidden = false;
      dropZone.hidden = true;
      cameraButton.disabled = false;
      cameraButton.hidden = true;
      cancelCameraButton.hidden = false;
      captureButton.hidden = false;
      await preview.play();
      captureButton.focus();
      status.textContent = supportsCamera === 'video' ? 'Camera ready. Start recording when you are ready.' : 'Camera ready. Take a photo when you are ready.';
      captureButton.textContent = supportsCamera === 'video' ? 'Start recording' : 'Take photo';
    } catch (error) {
      showCameraError(error);
    }
  };

  const startRecording = () => {
    if (!mediaStream) return;
    if (typeof MediaRecorder === 'undefined') {
      status.textContent = 'Video recording is not supported in this browser.';
      return;
    }
    const mimeType = supportedRecordingType();
    try {
      recordedChunks = [];
      discardRecording = false;
      recorder = new MediaRecorder(mediaStream, mimeType ? { mimeType } : undefined);
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size) recordedChunks.push(event.data);
      });
      recorder.addEventListener('error', () => {
        status.textContent = 'Video recording failed. Try again.';
        stopCamera();
      }, { once: true });
      recorder.addEventListener('stop', () => {
        if (discardRecording || !recordedChunks.length || disposed) return;
        const type = recorder?.mimeType || mimeType || 'video/webm';
        const extension = type.includes('mp4') ? 'mp4' : 'webm';
        const videoFile = new File(recordedChunks, `recording-${Date.now()}.${extension}`, { type });
        recordedChunks = [];
        submitFile(videoFile);
      }, { once: true });
      recorder.start();
      captureButton.textContent = 'Stop and use video';
      captureButton.setAttribute('aria-pressed', 'true');
      captureButton.classList.add('is-recording');
      status.textContent = 'Recording. Select stop when you are done.';
    } catch (error) {
      showCameraError(error);
    }
  };

  cameraButton.addEventListener('click', () => void openCamera());
  captureButton.addEventListener('click', () => {
    if (supportsCamera === 'video') {
      if (recorder?.state === 'recording') {
        captureButton.disabled = true;
        recorder.stop();
        captureButton.classList.remove('is-recording');
        captureButton.setAttribute('aria-pressed', 'false');
        status.textContent = 'Finishing video…';
      } else {
        startRecording();
      }
    } else {
      void takePhoto();
    }
  });
  cancelCameraButton.addEventListener('click', () => {
    stopCamera();
    status.textContent = 'Camera closed.';
  });

  cameraActions.append(captureButton, cancelCameraButton);
  camera.append(preview, cameraActions);
  dropZone.append(icon, dropTitle, dropHint, chooseLabel);
  card.append(brand, heading, help, input, dropZone);
  if (supportsCamera) card.append(cameraButton, camera);
  card.append(status);
  page.append(card);
  return page;
}
