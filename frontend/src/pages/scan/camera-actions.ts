export interface ScanCameraActionsDependencies {
  previewFrame: HTMLElement;
  startCamera: () => Promise<void>;
  captureFromCamera: () => void;
  getCameraActive: () => boolean;
  setCameraActive: (active: boolean) => void;
  addCapturedPage: (dataUrl: string, name: string) => void;
  getNextPageNumber: () => number;
  flashButton: HTMLButtonElement;
  getFlashEnabled: () => boolean;
  setFlashEnabled: (enabled: boolean) => void;
  setStatus: (message: string) => void;
}

export function createScanCameraActions({
  previewFrame,
  startCamera,
  captureFromCamera,
  getCameraActive,
  setCameraActive,
  addCapturedPage,
  getNextPageNumber,
  flashButton,
  getFlashEnabled,
  setFlashEnabled,
  setStatus,
}: ScanCameraActionsDependencies) {
  async function openCamera() {
    setCameraActive(true);
    try {
      await startCamera();
      setStatus('Camera live');
    } catch (error) {
      setCameraActive(false);
      setStatus('Unable to access camera');
      console.error('Camera initialization failed:', error);
    }
  }

  function capturePhoto() {
    if (!getCameraActive()) {
      setStatus('Open camera first');
      return;
    }

    captureFromCamera();
    requestAnimationFrame(() => {
      const capturedImage = previewFrame.querySelector('img');
      if (capturedImage?.src) {
        addCapturedPage(capturedImage.src, `Scan_${getNextPageNumber()}`);
      }
    });
  }

  function toggleFlash() {
    const flashEnabled = !getFlashEnabled();
    setFlashEnabled(flashEnabled);
    flashButton.textContent = flashEnabled ? 'Flash on' : 'Flash off';
    flashButton.classList.toggle('is-flash-active', flashEnabled);
    setStatus(flashEnabled ? 'Flash enabled' : 'Flash disabled');
  }

  return { openCamera, capturePhoto, toggleFlash };
}
