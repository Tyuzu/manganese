import type { EditorDocument, ProjectState } from './types';
import {
  blobToDataUrl,
  canvasToBlob,
  dataUrlToBlob,
  downloadBlob,
} from './renderer-assets';
import { stateFromDocument } from './project-state';

export async function buildPortableProject(doc: EditorDocument): Promise<Record<string, unknown>> {
  const source = await blobToDataUrl(doc.source);
  const mask = doc.hasMask
    ? await blobToDataUrl(await canvasToBlob(doc.maskCanvas, 'image/png'))
    : null;

  return {
    format: 'image-studio-project',
    version: 2,
    state: stateFromDocument(doc),
    assets: { source, mask },
  };
}

export async function exportProjectJson(doc: EditorDocument): Promise<void> {
  const project = await buildPortableProject(doc);

  const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
  const filename = doc.name.replace(/\.[^.]+$/, '') + '.image-studio.json';
  downloadBlob(blob, filename);
}

export type ParsedProject = {
  state: ProjectState;
  source: Blob;
  mask: Blob | null;
};

export async function parseProjectJson(file: File): Promise<ParsedProject> {
  const parsed = JSON.parse(await file.text());

  if (parsed.format !== 'image-studio-project') {
    throw new Error('Unsupported project format.');
  }
  if (!Number.isInteger(parsed.version) || parsed.version < 1 || parsed.version > 2) {
    throw new Error('Unsupported project version.');
  }
  if (!parsed.assets?.source || typeof parsed.state !== 'object' || parsed.state === null) {
    throw new Error('Invalid project: source or state is missing.');
  }
  if (typeof parsed.state.name !== 'string' || !Number.isFinite(parsed.state.width) || !Number.isFinite(parsed.state.height)) {
    throw new Error('Invalid project state.');
  }

  const state = {
    ...parsed.state,
    filters: parsed.state.filters || {},
    adjustmentLayers: Array.isArray(parsed.state.adjustmentLayers) ? parsed.state.adjustmentLayers : [],
    maskLayers: Array.isArray(parsed.state.maskLayers) ? parsed.state.maskLayers : [],
  } as ProjectState;

  return {
    state,
    source: dataUrlToBlob(parsed.assets.source),
    mask: parsed.assets.mask ? dataUrlToBlob(parsed.assets.mask) : null,
  };
}
