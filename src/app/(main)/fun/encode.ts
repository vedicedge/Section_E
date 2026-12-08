/**
 * Shrinks a chosen photo in the browser before upload, so the database only ever stores small files.
 * Memes: at most 1280 px on the long side, WebP (JPEG where the browser can't make WebP), ~100 KB.
 * Stickers: fitted into a see-through 512×512 square, WebP (PNG on Safari, which can't make WebP).
 */

const TARGET = 100 * 1024;
const HARD_MAX = 150 * 1024;

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function load(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error('That file couldn’t be opened as an image. Try a JPG, PNG or WebP.');
  }
}

export async function encodeMeme(file: File): Promise<Blob> {
  const bmp = await load(file);
  let scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  for (let round = 0; round < 4; round++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.72, 0.6, 0.48]) {
      let blob = await toBlob(canvas, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q);
      if (blob && blob.size <= TARGET) return blob;
    }
    scale *= 0.75;
  }
  throw new Error('That image is too detailed to shrink. Try a screenshot of it instead.');
}

export async function encodeSticker(file: File): Promise<Blob> {
  const bmp = await load(file);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const fit = Math.min(512 / bmp.width, 512 / bmp.height);
  const w = Math.round(bmp.width * fit);
  const h = Math.round(bmp.height * fit);
  canvas.getContext('2d')!.drawImage(bmp, Math.round((512 - w) / 2), Math.round((512 - h) / 2), w, h);
  for (const q of [0.9, 0.75, 0.6, 0.45]) {
    const blob = await toBlob(canvas, 'image/webp', q);
    if (!blob || blob.type !== 'image/webp') break;
    if (blob.size <= TARGET) return blob;
  }
  const png = await toBlob(canvas, 'image/png');
  if (png && png.size <= HARD_MAX) return png;
  throw new Error('That sticker is too detailed. Try a simpler cut-out, or use Chrome to post it.');
}
