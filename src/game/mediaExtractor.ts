export interface CropRect {
  /** Normalized 0..1 coordinates relative to the full source image or video frame */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CustomTileItem {
  id: number;
  name: string;
  dataUrl: string;
  sourceType: 'image' | 'video';
  /** Matches getFileKey(file) so manual crop / timestamp editors find the original source File */
  sourceKey: string;
  /** Normalized crop region inside the source image or video frame */
  cropRect: CropRect;
  /** Exact source dimensions */
  sourceWidth?: number;
  sourceHeight?: number;
  /** For video tiles: exact timestamp in milliseconds */
  videoTimeMs?: number;
  /** For video tiles: total duration in milliseconds */
  videoDurationMs?: number;
}

interface CandidateCrop {
  dataUrl: string;
  signature: number[];
  score: number;
  cropRect: CropRect;
  videoTimeMs?: number;
}

const TILE_W = 132;
const TILE_H = 176;
export const TILE_ASPECT = TILE_W / TILE_H; // 0.75 (3:4)

export function getFileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function clampCropRect(rect: CropRect): CropRect {
  const w = Math.max(0.05, Math.min(1, rect.w));
  const h = Math.max(0.05, Math.min(1, rect.h));
  const x = Math.max(0, Math.min(1 - w, rect.x));
  const y = Math.max(0, Math.min(1 - h, rect.y));
  return { x, y, w, h };
}

/**
 * Returns the largest centered 3:4 crop rect inside a frame of size (srcW × srcH).
 */
export function computeCenteredCrop(srcW: number, srcH: number): CropRect {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  let ch = safeH;
  let cw = ch * TILE_ASPECT;
  if (cw > safeW) {
    cw = safeW;
    ch = cw / TILE_ASPECT;
  }
  return clampCropRect({
    x: (safeW - cw) / 2 / safeW,
    y: (safeH - ch) / 2 / safeH,
    w: cw / safeW,
    h: ch / safeH,
  });
}

function computeSignature(canvas: HTMLCanvasElement): number[] {
  const small = document.createElement('canvas');
  small.width = 8;
  small.height = 8;
  const ctx = small.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(canvas, 0, 0, 8, 8);
  const data = ctx.getImageData(0, 0, 8, 8).data;
  const sig: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    sig.push(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
  }
  return sig;
}

function signatureDistance(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(a[i] - b[i]);
  }
  return sum / a.length;
}

function computeRegionEnergy(
  imageData: ImageData,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
): { energy: number; meanLuma: number; lumaVar: number } {
  const { width, data } = imageData;
  const x0 = Math.max(0, Math.floor(sx));
  const y0 = Math.max(0, Math.floor(sy));
  const x1 = Math.min(width - 2, Math.floor(sx + sw));
  const y1 = Math.min(imageData.height - 2, Math.floor(sy + sh));

  const step = Math.max(2, Math.floor(Math.min(sw, sh) / 28));
  let edgeSum = 0;
  let lumaSum = 0;
  let lumaSqSum = 0;
  let count = 0;

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      const ir = (y * width + (x + 1)) * 4;
      const id = ((y + 1) * width + x) * 4;

      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const lr = 0.299 * data[ir] + 0.587 * data[ir + 1] + 0.114 * data[ir + 2];
      const ld = 0.299 * data[id] + 0.587 * data[id + 1] + 0.114 * data[id + 2];

      edgeSum += Math.abs(l - lr) + Math.abs(l - ld);
      lumaSum += l;
      lumaSqSum += l * l;
      count++;
    }
  }

  if (count === 0) return { energy: 0, meanLuma: 0, lumaVar: 0 };
  const meanLuma = lumaSum / count;
  const lumaVar = Math.max(0, lumaSqSum / count - meanLuma * meanLuma);
  return { energy: edgeSum / count, meanLuma, lumaVar };
}

function cropToTileDataUrl(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
): { dataUrl: string; signature: number[] } {
  const out = document.createElement('canvas');
  out.width = TILE_W;
  out.height = TILE_H;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f5efe2';
    ctx.fillRect(0, 0, TILE_W, TILE_H);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, TILE_W, TILE_H);
  }
  return {
    dataUrl: out.toDataURL('image/jpeg', 0.86),
    signature: computeSignature(out),
  };
}

function selectDistinctCandidates(
  candidates: CandidateCrop[],
  count: number,
  minDistance = 0.085,
): CandidateCrop[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const chosen: CandidateCrop[] = [];

  for (const cand of sorted) {
    if (chosen.length >= count) break;
    const tooSimilar = chosen.some((c) => signatureDistance(c.signature, cand.signature) < minDistance);
    if (!tooSimilar) {
      chosen.push(cand);
    }
  }

  if (chosen.length < count) {
    for (const cand of sorted) {
      if (chosen.length >= count) break;
      if (chosen.includes(cand)) continue;
      const tooSimilar = chosen.some((c) => signatureDistance(c.signature, cand.signature) < minDistance * 0.4);
      if (!tooSimilar) {
        chosen.push(cand);
      }
    }
  }

  if (chosen.length < count) {
    for (const cand of sorted) {
      if (chosen.length >= count) break;
      if (!chosen.includes(cand)) chosen.push(cand);
    }
  }

  return chosen;
}

function loadImageElement(file: File): Promise<{ img: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像を読み込めませんでした'));
    };
    img.src = url;
  });
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const target = Math.max(0, Math.min(video.duration || 0, timeSec));
    if (Math.abs(video.currentTime - target) < 0.005) {
      resolve();
      return;
    }
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = target;
  });
}

/**
 * Renders a normalized cropRect from an image File into a crisp 3:4 tile dataUrl.
 */
export async function renderImageCrop(
  file: File,
  cropRect: CropRect,
): Promise<{ dataUrl: string; width: number; height: number; cropRect: CropRect }> {
  const { img, url } = await loadImageElement(file);
  try {
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const rect = clampCropRect(cropRect);
    const sx = rect.x * natW;
    const sy = rect.y * natH;
    const sw = Math.max(1, rect.w * natW);
    const sh = Math.max(1, rect.h * natH);
    const { dataUrl } = cropToTileDataUrl(img, sx, sy, sw, sh);
    return { dataUrl, width: natW, height: natH, cropRect: rect };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Seeks a video File to `timeMs` (milliseconds) and renders the cropped 3:4 tile frame.
 */
export async function renderVideoFrameAtMs(
  file: File,
  timeMs: number,
  cropRect?: CropRect,
): Promise<{
  dataUrl: string;
  durationMs: number;
  width: number;
  height: number;
  cropRect: CropRect;
  clampedMs: number;
}> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        resolve();
      };
      const onError = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        reject(new Error('動画を読み込めませんでした'));
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
    });

    const durationMs = Math.max(1, Math.round((Number.isFinite(video.duration) ? video.duration : 1) * 1000));
    const clampedMs = Math.max(0, Math.min(durationMs, Math.round(timeMs)));
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const rect = cropRect ? clampCropRect(cropRect) : computeCenteredCrop(vw, vh);

    await seekVideo(video, clampedMs / 1000);
    const sx = rect.x * vw;
    const sy = rect.y * vh;
    const sw = Math.max(1, rect.w * vw);
    const sh = Math.max(1, rect.h * vh);
    const { dataUrl } = cropToTileDataUrl(video, sx, sy, sw, sh);

    return {
      dataUrl,
      durationMs,
      width: vw,
      height: vh,
      cropRect: rect,
      clampedMs,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Generates `targetCount` distinct random timestamps (in ms) across `[0, durationMs]`.
 * Uses jittered stratification so timestamps feel truly random while covering the full video length.
 */
export function generateRandomTimestampsMs(durationMs: number, count: number): number[] {
  const safeDur = Math.max(1, Math.round(durationMs));
  const safeCount = Math.max(1, Math.floor(count));
  if (safeDur <= 10) {
    return Array.from({ length: safeCount }, () => Math.floor(Math.random() * (safeDur + 1)));
  }

  const maxMs = Math.max(0, safeDur - 20);
  const bucket = maxMs / safeCount;
  const times: number[] = [];

  for (let i = 0; i < safeCount; i++) {
    const start = i * bucket;
    const raw = start + Math.random() * bucket;
    times.push(Math.max(0, Math.min(maxMs, Math.round(raw))));
  }

  // Shuffle order so tile IDs are not forced chronological
  for (let i = times.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [times[i], times[j]] = [times[j], times[i]];
  }
  return times;
}

/**
 * Automatically recognizes salient distinct regions in an image and records their normalized cropRects
 * so the user can manually drag/resize any tile's visible crop region afterward.
 */
export async function extractTilesFromImage(
  file: File,
  targetCount: number,
  seedOffset = 0,
): Promise<Omit<CustomTileItem, 'id'>[]> {
  const { img, url } = await loadImageElement(file);
  const sourceKey = getFileKey(file);
  try {
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const maxDim = 680;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(80, Math.round(natW * scale));
    const h = Math.max(80, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvasの初期化に失敗しました');
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);

    const candidates: CandidateCrop[] = [];
    const scaleFractions = [0.34, 0.52, 0.78];
    const jitter = (seedOffset % 7) * 0.04;

    // Always include a clean centered full-height 3:4 crop so the whole image is represented too
    const centerRect = computeCenteredCrop(natW, natH);
    const centerCrop = cropToTileDataUrl(
      canvas,
      centerRect.x * w,
      centerRect.y * h,
      centerRect.w * w,
      centerRect.h * h,
    );
    candidates.push({
      dataUrl: centerCrop.dataUrl,
      signature: centerCrop.signature,
      score: 9999,
      cropRect: centerRect,
    });

    for (const frac of scaleFractions) {
      let ch = Math.max(44, h * frac);
      let cw = ch * TILE_ASPECT;
      if (cw > w * 0.94) {
        cw = w * 0.94;
        ch = cw / TILE_ASPECT;
      }
      if (ch > h * 0.94) {
        ch = h * 0.94;
        cw = ch * TILE_ASPECT;
      }

      const maxX = Math.max(0, w - cw);
      const maxY = Math.max(0, h - ch);
      const cols = Math.max(2, Math.min(4, Math.floor(w / (cw * 0.68))));
      const rows = Math.max(2, Math.min(4, Math.floor(h / (ch * 0.68))));

      for (let ry = 0; ry < rows; ry++) {
        for (let cx = 0; cx < cols; cx++) {
          const sx = Math.min(
            maxX,
            Math.max(0, (cols === 1 ? 0.5 : cx / (cols - 1)) * maxX + (ry % 2 === 1 ? jitter * w : 0)),
          );
          const sy = Math.min(
            maxY,
            Math.max(0, (rows === 1 ? 0.5 : ry / (rows - 1)) * maxY + (cx % 2 === 1 ? jitter * h : 0)),
          );

          const { energy, meanLuma, lumaVar } = computeRegionEnergy(imgData, sx, sy, cw, ch);
          if (lumaVar < 80 && (meanLuma < 20 || meanLuma > 240)) continue;

          const randFactor = seedOffset === 0 ? 1 : 0.72 + Math.random() * 0.56;
          const score = (energy * 1.4 + Math.sqrt(lumaVar) * 0.65) * randFactor;
          const cropped = cropToTileDataUrl(canvas, sx, sy, cw, ch);
          candidates.push({
            dataUrl: cropped.dataUrl,
            signature: cropped.signature,
            score,
            cropRect: clampCropRect({
              x: sx / w,
              y: sy / h,
              w: cw / w,
              h: ch / h,
            }),
          });
        }
      }
    }

    const picked = selectDistinctCandidates(candidates, targetCount, 0.08);
    const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 10) || '画像';
    return picked.map((p, idx) => ({
      name: `${baseName}-${idx + 1}`,
      dataUrl: p.dataUrl,
      sourceType: 'image' as const,
      sourceKey,
      cropRect: p.cropRect,
      sourceWidth: natW,
      sourceHeight: natH,
    }));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Picks random timestamps (in ms) across the full video duration and renders each as a 3:4 tile.
 * Preserves `videoTimeMs` and `videoDurationMs` so every tile can be manually adjusted afterward.
 */
export async function extractRandomTilesFromVideo(
  file: File,
  targetCount: number,
): Promise<Omit<CustomTileItem, 'id'>[]> {
  const url = URL.createObjectURL(file);
  const sourceKey = getFileKey(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        resolve();
      };
      const onError = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        reject(new Error('動画を読み込めませんでした'));
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
    });

    const durationMs = Math.max(1, Math.round((Number.isFinite(video.duration) ? video.duration : 1) * 1000));
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const defaultRect = computeCenteredCrop(vw, vh);

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 560 / Math.max(vw, vh));
    canvas.width = Math.max(80, Math.round(vw * scale));
    canvas.height = Math.max(80, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvasの初期化に失敗しました');

    const timestamps = generateRandomTimestampsMs(durationMs, targetCount);
    const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 10) || '動画';
    const items: Omit<CustomTileItem, 'id'>[] = [];

    for (let i = 0; i < timestamps.length; i++) {
      let chosenMs = timestamps[i];
      await seekVideo(video, chosenMs / 1000);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Briefly retry once if the random frame happens to be pitch-black fade
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { meanLuma } = computeRegionEnergy(imgData, 0, 0, canvas.width, canvas.height);
      if (meanLuma < 12 && durationMs > 200) {
        chosenMs = Math.round(Math.random() * Math.max(1, durationMs - 20));
        await seekVideo(video, chosenMs / 1000);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }

      const sx = defaultRect.x * canvas.width;
      const sy = defaultRect.y * canvas.height;
      const sw = Math.max(1, defaultRect.w * canvas.width);
      const sh = Math.max(1, defaultRect.h * canvas.height);
      const { dataUrl } = cropToTileDataUrl(canvas, sx, sy, sw, sh);

      items.push({
        name: `${baseName}-${i + 1}`,
        dataUrl,
        sourceType: 'video',
        sourceKey,
        cropRect: defaultRect,
        sourceWidth: vw,
        sourceHeight: vh,
        videoTimeMs: chosenMs,
        videoDurationMs: durationMs,
      });
    }

    return items;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Extracts custom tile images from one or more uploaded images and/or videos.
 * - Images: auto-detected 3:4 regions (user can drag-crop any tile manually afterward)
 * - Videos: random timestamps in ms across each video's length (user can edit ms manually afterward)
 */
export async function extractTilesFromFiles(
  files: File[],
  targetCount: number,
  seedOffset = 0,
): Promise<CustomTileItem[]> {
  if (files.length === 0) return [];
  const perFile = Math.max(1, Math.ceil(targetCount / files.length));
  const collected: Omit<CustomTileItem, 'id'>[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const remainingSlots = Math.max(1, targetCount - collected.length);
    const takeCount = i === files.length - 1 ? remainingSlots : Math.min(perFile, remainingSlots);

    if (file.type.startsWith('video/')) {
      const items = await extractRandomTilesFromVideo(file, takeCount);
      collected.push(...items);
    } else if (file.type.startsWith('image/')) {
      const items = await extractTilesFromImage(file, takeCount, seedOffset);
      collected.push(...items);
    }
  }

  return collected.slice(0, targetCount).map((item, idx) => ({
    ...item,
    id: idx,
  }));
}

export function formatMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const s = (safe / 1000).toFixed(2);
  return `${safe.toLocaleString()}ms (${s}秒)`;
}
