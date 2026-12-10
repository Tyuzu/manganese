# Image Studio Improvement Status

Status legend:
- ✅ Done
- 🟡 Partially implemented
- ⬜ Pending

## 1. Fix correctness issues
- ⬜ Share project action: UI exists, but no handler or share/clipboard implementation is currently connected.
- ⬜ Clear active mask: currently clears the composite mask, rather than clearing only the active mask layer and rebuilding the composite.
- ⬜ Active-mask history: painting and undo history are not consistently scoped to the active mask.
- 🟡 Render cancellation: existing preview/export cancellation exists, but superseded jobs can still overlap and need stricter lifecycle control.
- 🟡 Bitmap and timer disposal: basic cleanup exists; temporary bitmap and timeout cleanup still needs complete auditing.

## 2. Improve the initial experience
- ⬜ Centered drop/open landing state with onboarding.
- 🟡 Open-image and drag-and-drop text is present, but it is not a dedicated polished empty-state workflow.
- ✅ Export dialog shell exists in the DOM.
- ⬜ Tool onboarding hints for brush, hand, loupe, and crop.

## 3. Reduce interface clutter
- 🟡 Sidebars can be collapsed and resized.
- 🟡 Tool groups use collapsible details sections.
- ⬜ Crop fields and export quality fully moved to contextual panels.
- 🟡 Common view and transform controls exist, but remain distributed across sidebars.
- 🟡 Workflow shortcut text exists; compact icons and complete tooltips remain pending.

## 4. Add proper editing workflow
- 🟡 `EditHistory` infrastructure is implemented in `history.ts`.
- ⬜ `EditHistory` is not yet connected to the active editor controller.
- ⬜ Visible undo/redo state is not integrated.
- ⬜ History does not yet cover all live actions such as filter drags, text, and mask strokes.
- ⬜ Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+O, and Ctrl/Cmd+S shortcuts are not connected end-to-end.
- ⬜ History is not preserved across autosaves.

## 5. Improve mask editing
- 🟡 Brush size, hardness, opacity, flow, erase, and feather controls exist.
- ⬜ Brush opacity/flow are not fully applied to mask compositing.
- ⬜ Ellipse and polygon tools are placeholder-style behavior and need real shape drawing.
- ⬜ Live brush preview and pressure sensitivity.
- ⬜ Feathering and inverted mask layers need consistent renderer application.
- ⬜ Mask thumbnails and per-layer enable/disable controls.

## 6. Improve rendering
- 🟡 Preview and full-resolution export use separate entry paths, but can share more caching and lifecycle logic.
- 🟡 Filter input updates schedule a debounced preview.
- ⬜ Dedicated effect-only slider render path.
- 🟡 Worker and bitmap caches exist; cache reuse still needs tuning.
- 🟡 Preview cache keys use serialized document state and revision invalidation.
- 🟡 Worker fallback exists, but worker crash recovery and fallback telemetry need stronger reporting.

## 7. Strengthen project portability
- ✅ Imported JSON format, required assets, state type, width, and height are validated.
- 🟡 Project version migration accepts known versions but still needs explicit migration functions for older structures.
- ⬜ Document thumbnails in IndexedDB.
- 🟡 Autosave status is shown, while failed-save reporting and recovery need improvement.
- ⬜ Confirmation before deleting individual projects or flushing all projects.
- ⬜ Compression for portable project JSON and IndexedDB source blobs.

## 8. Improve accessibility and responsiveness
- 🟡 Range inputs and canvas have some accessible labels.
- ✅ Visible focus styles for key controls.
- ✅ Export uses a native dialog shell.
- ⬜ Project-import dialog workflow.
- 🟡 Responsive sidebar rules exist, but tablet and phone sidebars are not yet drawer-style overlays.
- 🟡 Preview sizing is responsive but still references fixed 1080×720 fit limits and 3072-pixel caps.

## 9. Split the implementation
- ✅ Initial module separation exists:
  - `history.ts`
  - `document.ts`
  - `dom.ts`
  - `export.ts`
  - `project.ts`
  - `storage.ts`
  - `renderer.ts`
  - `types.ts`
- 🟡 Undo/redo history module exists but is not integrated.
- ⬜ Extract `ImageStudioController`.
- ⬜ Extract `MaskController`.
- ⬜ Extract `KeyboardShortcuts`.
- ⬜ Extract `ExportManager`.
- ⬜ Extract `ToolManager`.
- 🟡 `DocumentManager` responsibilities are partly represented by document/storage modules.

## Highest-priority remaining work
1. Integrate the edit history module into `ImageStudio.ts`.
2. Implement active-mask painting, clearing, undo, and mask thumbnails correctly.
3. Connect share, export dialog, keyboard shortcuts, and flush confirmation.
4. Replace placeholder ellipse/polygon behavior with real shape tools.
5. Improve worker fallback telemetry and complete resource disposal.
6. Add thumbnails and stronger IndexedDB autosave reporting.
7. Finish responsive drawers and contextual export/crop panels.