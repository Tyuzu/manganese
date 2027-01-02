import type { CropRect, EditorDocument } from './types';

export function createCropOverlay(options: {
  root: HTMLElement;
  canvasFrame: HTMLDivElement;
  getDocument: () => EditorDocument | null;
  isCropActive: () => boolean;
  onApply: (doc: EditorDocument, crop: CropRect) => void;
}): { refresh: () => void } {
  let rect = { x: 0.05, y: 0.05, width: 0.90, height: 0.90 };
  let overlay: SVGSVGElement | null = null;
  let activeHandle: number | null = null;

  const clampRect = () => {
    rect.width = Math.max(0.02, Math.min(1 - rect.x, rect.width));
    rect.height = Math.max(0.02, Math.min(1 - rect.y, rect.height));
  };

  const update = () => {
    if (!overlay) return;
    const x = rect.x * 1000;
    const y = rect.y * 1000;
    const w = rect.width * 1000;
    const h = rect.height * 1000;

    overlay.querySelector<SVGPathElement>('.ie-crop-dim')
      ?.setAttribute('d', `M0 0H1000V1000H0Z M${x} ${y}H${x + w}V${y + h}H${x}Z`);

    const outline = overlay.querySelector<SVGRectElement>('.ie-crop-outline');
    if (outline) {
      outline.setAttribute('x', String(x));
      outline.setAttribute('y', String(y));
      outline.setAttribute('width', String(w));
      outline.setAttribute('height', String(h));
    }

    const points = [
      [x, y], [x + w, y], [x + w, y + h], [x, y + h],
      [x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2],
    ];
    overlay.querySelectorAll<SVGCircleElement>('.ie-crop-handle').forEach((handle, index) => {
      handle.setAttribute('cx', String(points[index][0]));
      handle.setAttribute('cy', String(points[index][1]));
    });
  };

  const syncFields = (doc: EditorDocument) => {
    const base = doc.crop;
    const source = base
      ? {
          x: base.x + rect.x * base.width,
          y: base.y + rect.y * base.height,
          width: rect.width * base.width,
          height: rect.height * base.height,
        }
      : {
          x: rect.x * doc.width,
          y: rect.y * doc.height,
          width: rect.width * doc.width,
          height: rect.height * doc.height,
        };

    const fields: Array<[string, number]> = [
      ['crop-x', source.x], ['crop-y', source.y],
      ['crop-width', source.width], ['crop-height', source.height],
    ];
    fields.forEach(([role, value]) => {
      const input = options.root.querySelector<HTMLInputElement>(`[data-role="${role}"]`);
      if (input) input.value = String(Math.max(role.includes('width') || role.includes('height') ? 1 : 0, Math.round(value)));
    });
  };

  const createOverlay = () => {
    overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    overlay.classList.add('ie-crop-overlay');
    overlay.setAttribute('viewBox', '0 0 1000 1000');
    overlay.setAttribute('preserveAspectRatio', 'none');

    const dim = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    dim.classList.add('ie-crop-dim');
    dim.setAttribute('fill-rule', 'evenodd');
    overlay.append(dim);

    const outline = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    outline.classList.add('ie-crop-outline');
    overlay.append(outline);

    for (let index = 0; index < 8; index++) {
      const handle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      handle.classList.add('ie-crop-handle', index < 4 ? 'ie-crop-corner' : 'ie-crop-side');
      handle.setAttribute('r', index < 4 ? '14' : '10');

      handle.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        activeHandle = index;
        handle.setPointerCapture(event.pointerId);
      });

      handle.addEventListener('pointermove', (event) => {
        if (activeHandle !== index) return;
        const doc = options.getDocument();
        if (!doc) return;
        const frame = options.canvasFrame.getBoundingClientRect();
        if (!frame.width || !frame.height) return;

        const px = Math.max(0, Math.min(1, (event.clientX - frame.left) / frame.width));
        const py = Math.max(0, Math.min(1, (event.clientY - frame.top) / frame.height));
        const right = rect.x + rect.width;
        const bottom = rect.y + rect.height;

        if (index === 0) {
          rect.x = Math.min(px, right - 0.02); rect.y = Math.min(py, bottom - 0.02);
          rect.width = right - rect.x; rect.height = bottom - rect.y;
        } else if (index === 1) {
          rect.width = Math.max(0.02, px - rect.x); rect.y = Math.min(py, bottom - 0.02);
          rect.height = bottom - rect.y;
        } else if (index === 2) {
          rect.width = Math.max(0.02, px - rect.x); rect.height = Math.max(0.02, py - rect.y);
        } else if (index === 3) {
          rect.x = Math.min(px, right - 0.02); rect.width = right - rect.x;
          rect.height = Math.max(0.02, py - rect.y);
        } else if (index === 4) {
          rect.y = Math.min(py, bottom - 0.02); rect.height = bottom - rect.y;
        } else if (index === 5) {
          rect.width = Math.max(0.02, px - rect.x);
        } else if (index === 6) {
          rect.height = Math.max(0.02, py - rect.y);
        } else {
          rect.x = Math.min(px, right - 0.02); rect.width = right - rect.x;
        }

        clampRect();
        update();
        syncFields(doc);
      });

      const finish = (event: PointerEvent) => {
        if (activeHandle !== index) return;
        activeHandle = null;
        try { if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId); } catch { }
        const doc = options.getDocument();
        if (!doc) return;
        const base = doc.crop;
        const crop: CropRect = base
          ? {
              x: Math.round(base.x + rect.x * base.width),
              y: Math.round(base.y + rect.y * base.height),
              width: Math.max(1, Math.round(rect.width * base.width)),
              height: Math.max(1, Math.round(rect.height * base.height)),
            }
          : {
              x: Math.round(rect.x * doc.width),
              y: Math.round(rect.y * doc.height),
              width: Math.max(1, Math.round(rect.width * doc.width)),
              height: Math.max(1, Math.round(rect.height * doc.height)),
            };
        options.onApply(doc, crop);
      };

      handle.addEventListener('pointerup', finish);
      handle.addEventListener('pointercancel', finish);
      overlay.append(handle);
    }

    options.canvasFrame.append(overlay);
  };

  const refresh = () => {
    const doc = options.getDocument();
    if (!doc || !options.isCropActive()) {
      if (overlay) overlay.style.display = 'none';
      return;
    }
    if (!overlay) createOverlay();
    overlay!.style.display = 'block';
    if (doc.crop) rect = { x: 0, y: 0, width: 1, height: 1 };
    update();
    syncFields(doc);
  };

  return { refresh };
}
