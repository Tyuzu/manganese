import {
  applyEditorSnapshot,
  serializeEditorSnapshot,
  type SerializedEditorStateInput,
} from './editor-state';
import type { VideoEditorState } from './types';

export interface VideoEditorStateControllerDependencies {
  getCurrentState: () => SerializedEditorStateInput;
  setCurrentState: (state: SerializedEditorStateInput) => void;
  syncRuntime: () => void;
}

export function createVideoEditorStateController({
  getCurrentState,
  setCurrentState,
  syncRuntime,
}: VideoEditorStateControllerDependencies) {
  function serialize() {
    return serializeEditorSnapshot(getCurrentState());
  }

  function restore(incoming: Partial<VideoEditorState>) {
    const next = applyEditorSnapshot(getCurrentState(), incoming);
    setCurrentState(next);
    syncRuntime();
  }

  return { serialize, restore };
}
