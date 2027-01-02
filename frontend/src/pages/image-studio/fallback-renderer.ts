import type { EditorDocument, ExportMime, FilterState, RenderResult } from './types';
import { canvasToBlob } from './renderer-assets';
import { clamp, getGeometry } from './renderer-geometry';

export async function renderFallback(
  doc: EditorDocument,
  width: number,
  height: number,
  maskBitmap: ImageBitmap | null,
  mime: ExportMime | null,
  quality: number
): Promise<RenderResult> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!ctx) throw new Error('Could not create fallback canvas.');

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }

  const geometry = getGeometry(doc);
  const scale = Math.min(width / geometry.width, height / geometry.height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(geometry.rotation * Math.PI / 180);
  ctx.scale(scale * (doc.flipX ? -1 : 1), scale * (doc.flipY ? -1 : 1));
  if (doc.filters.blur > 0) ctx.filter = 'blur(' + (doc.filters.blur * scale) + 'px)';
  ctx.drawImage(
    doc.bitmap,
    geometry.crop.x,
    geometry.crop.y,
    geometry.crop.width,
    geometry.crop.height,
    -geometry.crop.width / 2,
    -geometry.crop.height / 2,
    geometry.crop.width,
    geometry.crop.height
  );
  ctx.restore();

  let maskCanvas: HTMLCanvasElement | null = null;
  if (maskBitmap) {
    maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskContext?.drawImage(maskBitmap, 0, 0, width, height);
  }

  const filters = { ...doc.filters };
  for (const layer of doc.adjustmentLayers) {
    if (!layer.enabled) continue;
    for (const key of Object.keys(filters) as Array<keyof FilterState>) {
      filters[key] = filters[key] + layer.filters[key];
      if (key === 'blur') filters[key] = Math.max(0, Math.min(20, filters[key]));
      else if (key === 'vignette') filters[key] = Math.max(0, Math.min(100, filters[key]));
      else filters[key] = Math.max(-100, Math.min(100, filters[key]));
    }
  }

  const tileRows = 128;
  const tone = doc.tone || { shadows: 0, highlights: 0, blacks: 0, whites: 0, red: 0, green: 0, blue: 0 };
  const shadows = Number(tone.shadows || 0) / 100;
  const highlights = Number(tone.highlights || 0) / 100;
  const blacks = Number(tone.blacks || 0) / 100;
  const whites = Number(tone.whites || 0) / 100;
  const red = Number(tone.red || 0) / 100;
  const green = Number(tone.green || 0) / 100;
  const blue = Number(tone.blue || 0) / 100;

  for (let top = 0; top < height; top += tileRows) {
    const tileHeight = Math.min(tileRows, height - top);
    const image = ctx.getImageData(0, top, width, tileHeight);
    const maskData = doc.maskEnabled && maskCanvas
      ? maskCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, top, width, tileHeight).data
      : null;

    const data = image.data;
    const brightness = filters.brightness / 100 * 255;
    const contrast = 1 + filters.contrast / 100;
    const saturation = 1 + filters.saturation / 100;
    const exposure = Math.pow(2, filters.exposure / 100);
    const temperature = filters.temperature * 0.6;
    const vignette = filters.vignette / 100;

    for (let y = 0; y < tileHeight; y++) {
      const ny = (top + y - height / 2) / Math.max(1, height / 2);
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const originalR = data[i];
        const originalG = data[i + 1];
        const originalB = data[i + 2];
        const amount = maskData ? maskData[i + 3] / 255 : 1;
        if (amount <= 0) continue;

        const luminance = originalR * 0.2126 + originalG * 0.7152 + originalB * 0.0722;
        let r = luminance + (originalR - luminance) * saturation;
        let g = luminance + (originalG - luminance) * saturation;
        let b = luminance + (originalB - luminance) * saturation;

        r = (r - 127.5) * contrast + 127.5;
        g = (g - 127.5) * contrast + 127.5;
        b = (b - 127.5) * contrast + 127.5;

        r = r * exposure + brightness + temperature;
        g = g * exposure + brightness;
        b = b * exposure + brightness - temperature;

        if (vignette > 0) {
          const nx = (x - width / 2) / Math.max(1, width / 2);
          const d = Math.sqrt(nx * nx + ny * ny);
          const edge = clamp((d - 0.25) / 0.75, 0, 1);
          const factor = 1 - vignette * edge * 0.85;
          r *= factor;
          g *= factor;
          b *= factor;
        }

        if (shadows !== 0 || highlights !== 0 || blacks !== 0 || whites !== 0) {
          const lum = clamp((r + g + b) / 765, 0, 1);
          r += shadows * (1 - lum) * 255;
          g += shadows * (1 - lum) * 255;
          b += shadows * (1 - lum) * 255;
          r += highlights * lum * 255;
          g += highlights * lum * 255;
          b += highlights * lum * 255;
          r -= blacks * 255 * (1 - lum);
          g -= blacks * 255 * (1 - lum);
          b -= blacks * 255 * (1 - lum);
          r += whites * 255 * lum;
          g += whites * 255 * lum;
          b += whites * 255 * lum;
        }

        r += red * 255;
        g += green * 255;
        b += blue * 255;

        data[i] = clamp(originalR + (r - originalR) * amount, 0, 255);
        data[i + 1] = clamp(originalG + (g - originalG) * amount, 0, 255);
        data[i + 2] = clamp(originalB + (b - originalB) * amount, 0, 255);
      }
    }

    ctx.putImageData(image, 0, top);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  if (doc.text.trim()) {
    ctx.save();
    const font = String(doc.textFont || 'Inter').replace(/["']/g, '');
    ctx.font = 'bold ' + Math.max(16, Math.round(width * 0.035)) + 'px "' + font + '", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const opacity = clamp(Number(doc.textOpacity ?? 100) / 100, 0, 1);
    const textHex = String(doc.textColor || '#ffffff').replace('#', '');
    const textValue = parseInt(textHex.length === 3 ? textHex.split('').map((char) => char + char).join('') : textHex, 16);
    ctx.fillStyle = Number.isFinite(textValue)
      ? 'rgba(' + ((textValue >> 16) & 255) + ',' + ((textValue >> 8) & 255) + ',' + (textValue & 255) + ',' + opacity + ')'
      : 'rgba(255,255,255,' + opacity + ')';
    ctx.shadowColor = 'rgba(0,0,0,' + clamp(Number(doc.textShadow || 0) / 40 * 0.8, 0, 0.8) + ')';
    ctx.shadowBlur = Number(doc.textShadow || 0) * width / 1000;
    const x = width / 2;
    const y = height - Math.max(18, height * 0.035);
    const stroke = Number(doc.textStroke || 0);
    if (stroke > 0) {
      ctx.lineWidth = stroke * width / 1000;
      ctx.strokeStyle = 'rgba(0,0,0,' + opacity + ')';
      ctx.strokeText(doc.text, x, y);
    }
    ctx.fillText(doc.text, x, y);
    ctx.restore();
  }

  if (mime) {
    const blob = await canvasToBlob(canvas, mime, quality);
    return { blob, width, height };
  }

  const bitmap = await createImageBitmap(canvas);
  return { bitmap, width, height };
}
