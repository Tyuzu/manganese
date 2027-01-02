import { createProjectHistory } from './history';
import { createProjectLifecycleController } from './project-lifecycle';
import type { VideoEditorState, VideoTab } from './types';

export interface VideoProjectRuntimeDependencies {
  getVideoFile: () => File | null;
  serializeState: () => VideoEditorState;
  restoreState: (state: Partial<VideoEditorState>) => void;
  setVideoFile: (file: File, restoredState?: Partial<VideoEditorState>) => void;
  setActiveTab: (tab: VideoTab) => void;
  switchTab: (tab: VideoTab) => void;
  updatePlaybackRateFromCurve: () => void;
  getVideoElementSrc: () => string;
  renderToolControls: () => void;
}

export function createVideoProjectRuntime({
  getVideoFile,
  serializeState,
  restoreState,
  setVideoFile,
  setActiveTab,
  switchTab,
  updatePlaybackRateFromCurve,
  getVideoElementSrc,
  renderToolControls,
}: VideoProjectRuntimeDependencies) {
  let projectDb: IDBDatabase | null = null;
  let cachedVideoFile: File | null = null;
  let cachedVideoDataUrl: string | null = null;
  let projectLifecycleController!: ReturnType<typeof createProjectLifecycleController>;

  const projectHistory = createProjectHistory({
    createSnapshot: serializeState,
    restoreSnapshot: restoreState,
    onSnapshot: () => {
      void projectLifecycleController.persistProjectState();
    },
  });

  projectLifecycleController = createProjectLifecycleController({
    getProjectDb: () => projectDb,
    setProjectDb: (next) => { projectDb = next; },
    getCachedVideoFile: () => cachedVideoFile,
    setCachedVideoFile: (next) => { cachedVideoFile = next; },
    getCachedVideoDataUrl: () => cachedVideoDataUrl,
    setCachedVideoDataUrl: (next) => { cachedVideoDataUrl = next; },
    getVideoFile,
    getSerializer: serializeState,
    restoreState,
    setVideoFile,
    getProjectHistory: () => projectHistory,
    setActiveTab,
    switchTab,
    updatePlaybackRateFromCurve,
    getVideoElementSrc,
    renderToolControls,
  });

  return {
    projectHistory,
    projectLifecycleController,
    getCachedVideoFile: () => cachedVideoFile,
    setCachedVideoFile: (next: File | null) => { cachedVideoFile = next; },
    getCachedVideoDataUrl: () => cachedVideoDataUrl,
    setCachedVideoDataUrl: (next: string | null) => { cachedVideoDataUrl = next; },
  };
}
