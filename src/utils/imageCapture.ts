import { BLUEPRINT_LIMITS } from '../types';

export interface CompressedPhoto {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  sizeBytes: number;
  width: number;
  height: number;
}

const TARGET_MAX_CHARS = 180000;
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52, 0.42] as const;

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.round((b64.length * 3) / 4);
}

function drawCoverCrop(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this photo.');
  }

  // Light neutral background in case source has transparent edges
  ctx.fillStyle = '#F3F5F0';
  ctx.fillRect(0, 0, targetW, targetH);

  const targetRatio = targetW / targetH;
  const srcRatio = srcW / srcH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > targetRatio) {
    sw = srcH * targetRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / targetRatio;
    sy = (srcH - sh) / 2;
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas;
}

export function compressImageSource(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number
): CompressedPhoto {
  if (!srcW || !srcH) {
    throw new Error('Could not read photo dimensions. Please try again.');
  }

  const sizeCandidates: Array<[number, number]> = [
    [640, 480],
    [520, 390],
    [400, 300],
  ];

  for (const [targetW, targetH] of sizeCandidates) {
    const canvas = drawCoverCrop(source, srcW, srcH, targetW, targetH);
    for (const quality of QUALITY_STEPS) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= TARGET_MAX_CHARS && dataUrl.length <= BLUEPRINT_LIMITS.IMAGE_DATA_URL_MAX) {
        return {
          dataUrl,
          mimeType: 'image/jpeg',
          sizeBytes: estimateBase64Bytes(dataUrl),
          width: targetW,
          height: targetH,
        };
      }
    }
  }

  throw new Error('Photo could not be compressed small enough. Please retake with closer framing.');
}

export function compressImageFile(file: File): Promise<CompressedPhoto> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Please capture or choose a valid image file.'));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const result = compressImageSource(img, img.naturalWidth, img.naturalHeight);
        resolve(result);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process photo.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image. Please try taking another photo.'));
    };
    img.src = objectUrl;
  });
}

export function formatPhotoSizeKb(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
