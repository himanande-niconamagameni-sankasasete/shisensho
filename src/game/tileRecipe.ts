import {
  RECIPE_COOKIE_PREFIX,
  clearChunkedCookie,
  getChunkedCookie,
  setChunkedCookie,
} from './cookies';
import {
  CropRect,
  CustomTileItem,
  MediaSource,
  clampCropRect,
  createUrlSource,
  renderImageCropFromSource,
  renderVideoFrameAtMsFromSource,
  validateMediaUrl,
} from './mediaExtractor';

export interface TileRecipeSource {
  id: string;
  kind: 'file' | 'url';
  mediaType: 'image' | 'video';
  name: string;
  /** Recorded URL (for kind='url') or recorded file path / filename memo (for kind='file') */
  path: string;
  url?: string;
  fileName?: string;
  fileSize?: number;
  fileLastModified?: number;
  width?: number;
  height?: number;
  durationMs?: number;
}

export interface TileRecipeEntry {
  name: string;
  sourceId: string;
  sourceType: 'image' | 'video';
  cropRect: CropRect;
  videoTimeMs?: number;
}

/**
 * Copyright-safe recipe manifest recording ONLY source paths/URLs, crop regions,
 * and video timestamps (ms). NEVER stores image pixels, dataUrl, or base64 data.
 */
export interface TileRecipeV1 {
  format: 'shisensho-tile-recipe';
  version: 1;
  createdAt: string;
  title: string;
  includesMediaData: false;
  sources: TileRecipeSource[];
  tiles: TileRecipeEntry[];
}

export const SAVED_RECIPES_KEY = 'shisensho_tile_recipes_v1';

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function roundCrop(rect: CropRect): CropRect {
  const c = clampCropRect(rect);
  return {
    x: round6(c.x),
    y: round6(c.y),
    w: round6(c.w),
    h: round6(c.h),
  };
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function buildTileRecipe(
  sources: MediaSource[],
  tiles: CustomTileItem[],
  title?: string,
): TileRecipeV1 {
  const sourceByKey = new Map<string, MediaSource>();
  for (const s of sources) {
    sourceByKey.set(s.key, s);
  }

  const keyToRecipeId = new Map<string, string>();
  const recipeSources: TileRecipeSource[] = [];
  const recipeTiles: TileRecipeEntry[] = [];

  for (const tile of tiles) {
    let sourceId = keyToRecipeId.get(tile.sourceKey);
    if (!sourceId) {
      const matched = sourceByKey.get(tile.sourceKey);
      sourceId = `src-${recipeSources.length + 1}`;
      keyToRecipeId.set(tile.sourceKey, sourceId);

      if (matched) {
        if (matched.kind === 'url') {
          recipeSources.push({
            id: sourceId,
            kind: 'url',
            mediaType: matched.mediaType,
            name: sanitizeText(matched.name, 80, 'URLメディア'),
            path: matched.url,
            url: matched.url,
            width: tile.sourceWidth,
            height: tile.sourceHeight,
            durationMs: tile.videoDurationMs,
          });
        } else {
          recipeSources.push({
            id: sourceId,
            kind: 'file',
            mediaType: matched.mediaType,
            name: sanitizeText(matched.name, 120, 'ローカルファイル'),
            path: sanitizeText(matched.path || matched.file.name, 300, matched.file.name),
            fileName: matched.file.name,
            fileSize: matched.size,
            fileLastModified: matched.lastModified,
            width: tile.sourceWidth,
            height: tile.sourceHeight,
            durationMs: tile.videoDurationMs,
          });
        }
      } else {
        const isUrl = tile.sourceKind === 'url' && Boolean(tile.sourceUrl);
        recipeSources.push({
          id: sourceId,
          kind: isUrl ? 'url' : 'file',
          mediaType: tile.sourceType,
          name: sanitizeText(tile.sourceFileName || tile.name, 120, 'ソース'),
          path: sanitizeText(tile.sourcePath || tile.sourceUrl || tile.sourceFileName, 300, ''),
          url: isUrl ? tile.sourceUrl : undefined,
          fileName: !isUrl ? tile.sourceFileName : undefined,
          fileSize: !isUrl ? tile.sourceFileSize : undefined,
          fileLastModified: !isUrl ? tile.sourceFileLastModified : undefined,
          width: tile.sourceWidth,
          height: tile.sourceHeight,
          durationMs: tile.videoDurationMs,
        });
      }
    } else {
      // Backfill width/height/durationMs if missing on earlier tile
      const existing = recipeSources.find((rs) => rs.id === sourceId);
      if (existing) {
        if (!existing.width && tile.sourceWidth) existing.width = tile.sourceWidth;
        if (!existing.height && tile.sourceHeight) existing.height = tile.sourceHeight;
        if (!existing.durationMs && tile.videoDurationMs) existing.durationMs = tile.videoDurationMs;
      }
    }

    recipeTiles.push({
      name: sanitizeText(tile.name, 60, `牌-${recipeTiles.length + 1}`),
      sourceId,
      sourceType: tile.sourceType,
      cropRect: roundCrop(tile.cropRect),
      ...(tile.sourceType === 'video' && typeof tile.videoTimeMs === 'number'
        ? { videoTimeMs: Math.max(0, Math.round(tile.videoTimeMs)) }
        : {}),
    });
  }

  const now = new Date();
  const defaultTitle =
    title?.trim() ||
    `牌レシピ ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return {
    format: 'shisensho-tile-recipe',
    version: 1,
    createdAt: now.toISOString(),
    title: sanitizeText(defaultTitle, 80, '牌レシピ'),
    includesMediaData: false,
    sources: recipeSources,
    tiles: recipeTiles,
  };
}

export function serializeTileRecipe(recipe: TileRecipeV1): string {
  // Always strip unexpected binary/pixel properties before serializing
  const clean: TileRecipeV1 = {
    format: 'shisensho-tile-recipe',
    version: 1,
    createdAt: recipe.createdAt,
    title: recipe.title,
    includesMediaData: false,
    sources: recipe.sources.map((s) => ({
      id: s.id,
      kind: s.kind,
      mediaType: s.mediaType,
      name: s.name,
      path: s.path,
      ...(s.kind === 'url' && s.url ? { url: s.url } : {}),
      ...(s.kind === 'file' && s.fileName ? { fileName: s.fileName } : {}),
      ...(s.kind === 'file' && typeof s.fileSize === 'number' ? { fileSize: s.fileSize } : {}),
      ...(s.kind === 'file' && typeof s.fileLastModified === 'number'
        ? { fileLastModified: s.fileLastModified }
        : {}),
      ...(typeof s.width === 'number' ? { width: s.width } : {}),
      ...(typeof s.height === 'number' ? { height: s.height } : {}),
      ...(typeof s.durationMs === 'number' ? { durationMs: s.durationMs } : {}),
    })),
    tiles: recipe.tiles.map((t) => ({
      name: t.name,
      sourceId: t.sourceId,
      sourceType: t.sourceType,
      cropRect: roundCrop(t.cropRect),
      ...(t.sourceType === 'video' && typeof t.videoTimeMs === 'number'
        ? { videoTimeMs: Math.max(0, Math.round(t.videoTimeMs)) }
        : {}),
    })),
  };
  return JSON.stringify(clean, null, 2);
}

export function parseTileRecipe(
  rawJson: string,
): { ok: true; recipe: TileRecipeV1 } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'JSONファイルの形式が正しくありません。' };
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'レシピデータの構造が無効です。' };
  }
  const obj = data as Record<string, unknown>;
  if (obj.format !== 'shisensho-tile-recipe' || obj.version !== 1) {
    return { ok: false, error: '対応していないレシピ形式です（shisensho-tile-recipe v1 が必要）。' };
  }
  if (!Array.isArray(obj.sources) || !Array.isArray(obj.tiles)) {
    return { ok: false, error: 'sources または tiles が見つかりません。' };
  }

  const parsedSources: TileRecipeSource[] = [];
  const validIds = new Set<string>();

  for (let i = 0; i < obj.sources.length; i++) {
    const rawSrc = obj.sources[i];
    if (!rawSrc || typeof rawSrc !== 'object') continue;
    const s = rawSrc as Record<string, unknown>;
    const id = sanitizeText(s.id, 60, `src-${i + 1}`);
    const kind = s.kind === 'url' ? 'url' : s.kind === 'file' ? 'file' : null;
    const mediaType = s.mediaType === 'video' ? 'video' : s.mediaType === 'image' ? 'image' : null;
    if (!kind || !mediaType) continue;

    if (kind === 'url') {
      const checked = validateMediaUrl(typeof s.url === 'string' ? s.url : typeof s.path === 'string' ? s.path : '');
      if (!checked.ok) {
        return { ok: false, error: `無効なURLが含まれています（${id}）: ${checked.error}` };
      }
      parsedSources.push({
        id,
        kind: 'url',
        mediaType,
        name: sanitizeText(s.name, 80, 'URLメディア'),
        path: checked.url,
        url: checked.url,
        width: typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : undefined,
        height: typeof s.height === 'number' && Number.isFinite(s.height) ? s.height : undefined,
        durationMs: typeof s.durationMs === 'number' && Number.isFinite(s.durationMs) ? s.durationMs : undefined,
      });
    } else {
      const fileName = sanitizeText(s.fileName ?? s.name, 160, `file-${i + 1}`);
      parsedSources.push({
        id,
        kind: 'file',
        mediaType,
        name: sanitizeText(s.name, 120, fileName),
        path: sanitizeText(s.path, 300, fileName),
        fileName,
        fileSize: typeof s.fileSize === 'number' && Number.isFinite(s.fileSize) && s.fileSize >= 0 ? s.fileSize : undefined,
        fileLastModified:
          typeof s.fileLastModified === 'number' && Number.isFinite(s.fileLastModified)
            ? s.fileLastModified
            : undefined,
        width: typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : undefined,
        height: typeof s.height === 'number' && Number.isFinite(s.height) ? s.height : undefined,
        durationMs: typeof s.durationMs === 'number' && Number.isFinite(s.durationMs) ? s.durationMs : undefined,
      });
    }
    validIds.add(id);
  }

  const parsedTiles: TileRecipeEntry[] = [];
  for (let i = 0; i < obj.tiles.length; i++) {
    const rawTile = obj.tiles[i];
    if (!rawTile || typeof rawTile !== 'object') continue;
    const t = rawTile as Record<string, unknown>;
    const sourceId = sanitizeText(t.sourceId, 60, '');
    if (!validIds.has(sourceId)) continue;
    const sourceType = t.sourceType === 'video' ? 'video' : t.sourceType === 'image' ? 'image' : null;
    if (!sourceType) continue;
    const rawCrop = t.cropRect as Record<string, unknown> | undefined;
    if (
      !rawCrop ||
      typeof rawCrop.x !== 'number' ||
      typeof rawCrop.y !== 'number' ||
      typeof rawCrop.w !== 'number' ||
      typeof rawCrop.h !== 'number' ||
      !Number.isFinite(rawCrop.x) ||
      !Number.isFinite(rawCrop.y) ||
      !Number.isFinite(rawCrop.w) ||
      !Number.isFinite(rawCrop.h)
    ) {
      continue;
    }

    parsedTiles.push({
      name: sanitizeText(t.name, 60, `牌-${parsedTiles.length + 1}`),
      sourceId,
      sourceType,
      cropRect: roundCrop({ x: rawCrop.x, y: rawCrop.y, w: rawCrop.w, h: rawCrop.h }),
      ...(sourceType === 'video' && typeof t.videoTimeMs === 'number' && Number.isFinite(t.videoTimeMs)
        ? { videoTimeMs: Math.max(0, Math.round(t.videoTimeMs)) }
        : {}),
    });
  }

  if (parsedTiles.length === 0) {
    return { ok: false, error: '有効な牌レシピ項目が含まれていません。' };
  }

  return {
    ok: true,
    recipe: {
      format: 'shisensho-tile-recipe',
      version: 1,
      createdAt: sanitizeText(obj.createdAt, 40, new Date().toISOString()),
      title: sanitizeText(obj.title, 80, '牌レシピ'),
      includesMediaData: false,
      sources: parsedSources,
      tiles: parsedTiles,
    },
  };
}

export function downloadTileRecipeJson(recipe: TileRecipeV1): void {
  const json = serializeTileRecipe(recipe);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date()
    .toISOString()
    .slice(0, 16)
    .replace('T', '-')
    .replace(':', '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `shisensho-recipe-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function loadSavedRecipes(): TileRecipeV1[] {
  try {
    const raw = localStorage.getItem(SAVED_RECIPES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const valid: TileRecipeV1[] = [];
    for (const item of arr) {
      const parsed = parseTileRecipe(JSON.stringify(item));
      if (parsed.ok) valid.push(parsed.recipe);
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveRecipesToStorage(recipes: TileRecipeV1[]): void {
  try {
    const clean = recipes.map((r) => JSON.parse(serializeTileRecipe(r)) as TileRecipeV1);
    localStorage.setItem(SAVED_RECIPES_KEY, JSON.stringify(clean.slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Matches already-loaded MediaSources against recipe sources so users don't have to re-pick
 * files that are already present or URLs that are already recorded.
 */
export function buildInitialSourceBinding(
  recipe: TileRecipeV1,
  existingSources: MediaSource[],
): Map<string, MediaSource> {
  const bound = new Map<string, MediaSource>();
  for (const rs of recipe.sources) {
    if (rs.kind === 'url' && rs.url) {
      bound.set(rs.id, createUrlSource(rs.url, rs.mediaType, rs.name));
      continue;
    }
    if (rs.kind === 'file') {
      const targetName = (rs.fileName || rs.name).toLowerCase();
      // Prefer exact name + size match
      let match = existingSources.find(
        (s) =>
          s.kind === 'file' &&
          s.file.name.toLowerCase() === targetName &&
          (rs.fileSize === undefined || s.size === rs.fileSize),
      );
      // Fallback to filename-only match
      if (!match) {
        match = existingSources.find(
          (s) => s.kind === 'file' && s.file.name.toLowerCase() === targetName,
        );
      }
      if (match) {
        bound.set(rs.id, { ...match, path: rs.path || match.path });
      }
    }
  }
  return bound;
}

/**
 * Reconstructs live CustomTileItems with the exact recorded cropRect and videoTimeMs
 * from the bound MediaSources (URLs and/or user-selected local files).
 */
export async function reconstructTilesFromRecipe(
  recipe: TileRecipeV1,
  resolvedSources: Map<string, MediaSource>,
): Promise<{
  tiles: CustomTileItem[];
  usedSources: MediaSource[];
  errors: { sourceId: string; message: string }[];
  missingSourceIds: string[];
}> {
  const tiles: CustomTileItem[] = [];
  const usedSourceMap = new Map<string, MediaSource>();
  const errors: { sourceId: string; message: string }[] = [];
  const failedSourceIds = new Set<string>();
  const missingSet = new Set<string>();

  for (const entry of recipe.tiles) {
    const src = resolvedSources.get(entry.sourceId);
    if (!src) {
      missingSet.add(entry.sourceId);
      continue;
    }
    if (failedSourceIds.has(entry.sourceId)) {
      continue;
    }

    try {
      if (entry.sourceType === 'video') {
        const rendered = await renderVideoFrameAtMsFromSource(
          src,
          entry.videoTimeMs ?? 0,
          entry.cropRect,
        );
        usedSourceMap.set(src.key, src);
        tiles.push({
          id: tiles.length,
          name: entry.name,
          dataUrl: rendered.dataUrl,
          sourceType: 'video',
          sourceKey: src.key,
          sourceKind: src.kind,
          sourcePath: src.path,
          sourceUrl: src.kind === 'url' ? src.url : undefined,
          sourceFileName: src.kind === 'file' ? src.file.name : undefined,
          sourceFileSize: src.kind === 'file' ? src.size : undefined,
          sourceFileLastModified: src.kind === 'file' ? src.lastModified : undefined,
          cropRect: rendered.cropRect,
          sourceWidth: rendered.width,
          sourceHeight: rendered.height,
          videoTimeMs: rendered.clampedMs,
          videoDurationMs: rendered.durationMs,
        });
      } else {
        const rendered = await renderImageCropFromSource(src, entry.cropRect);
        usedSourceMap.set(src.key, src);
        tiles.push({
          id: tiles.length,
          name: entry.name,
          dataUrl: rendered.dataUrl,
          sourceType: 'image',
          sourceKey: src.key,
          sourceKind: src.kind,
          sourcePath: src.path,
          sourceUrl: src.kind === 'url' ? src.url : undefined,
          sourceFileName: src.kind === 'file' ? src.file.name : undefined,
          sourceFileSize: src.kind === 'file' ? src.size : undefined,
          sourceFileLastModified: src.kind === 'file' ? src.lastModified : undefined,
          cropRect: rendered.cropRect,
          sourceWidth: rendered.width,
          sourceHeight: rendered.height,
        });
      }
    } catch (err) {
      failedSourceIds.add(entry.sourceId);
      errors.push({
        sourceId: entry.sourceId,
        message: err instanceof Error ? err.message : `復元に失敗しました: ${src.name}`,
      });
    }
  }

  return {
    tiles,
    usedSources: Array.from(usedSourceMap.values()),
    errors,
    missingSourceIds: Array.from(missingSet),
  };
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

/**
 * Compact copyright-safe cookie format:
 * - Zero image data, zero dataUrl, zero base64.
 * - Stores ONLY source path/URL, file size, cropRect (4 decimals), and videoTimeMs.
 */
interface CompactRecipeCookie {
  v: 1;
  t: string;
  d: string;
  s: (string | number | null)[][]; // [kind('u'|'f'), media('i'|'v'), name, path, fileSize?, durMs?]
  p: (string | number)[][]; // [name, srcIdx, type('i'|'v'), x, y, w, h, ms?]
}

export function saveRecipeToCookie(
  recipe: TileRecipeV1,
): { saved: boolean; bytes: number; chunks: number } {
  const srcIndex = new Map<string, number>();
  const sArr: (string | number | null)[][] = [];
  recipe.sources.forEach((s, idx) => {
    srcIndex.set(s.id, idx);
    sArr.push([
      s.kind === 'url' ? 'u' : 'f',
      s.mediaType === 'video' ? 'v' : 'i',
      s.name.slice(0, 48),
      (s.kind === 'url' ? s.url || s.path : s.path).slice(0, 220),
      s.kind === 'file' ? (s.fileSize ?? null) : null,
      s.durationMs ?? null,
    ]);
  });

  const pArr: (string | number)[][] = [];
  for (const t of recipe.tiles) {
    const idx = srcIndex.get(t.sourceId);
    if (idx === undefined) continue;
    const c = clampCropRect(t.cropRect);
    const row: (string | number)[] = [
      t.name.slice(0, 24),
      idx,
      t.sourceType === 'video' ? 'v' : 'i',
      round4(c.x),
      round4(c.y),
      round4(c.w),
      round4(c.h),
    ];
    if (t.sourceType === 'video' && typeof t.videoTimeMs === 'number') {
      row.push(Math.max(0, Math.round(t.videoTimeMs)));
    }
    pArr.push(row);
  }

  const compact: CompactRecipeCookie = {
    v: 1,
    t: recipe.title.slice(0, 40),
    d: recipe.createdAt,
    s: sArr,
    p: pArr,
  };
  const json = JSON.stringify(compact);
  const res = setChunkedCookie(RECIPE_COOKIE_PREFIX, json, 5);
  return { saved: res.saved, bytes: res.encodedBytes, chunks: res.chunks };
}

export function loadRecipeFromCookie(): TileRecipeV1 | null {
  const raw = getChunkedCookie(RECIPE_COOKIE_PREFIX);
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as CompactRecipeCookie;
    if (!obj || obj.v !== 1 || !Array.isArray(obj.s) || !Array.isArray(obj.p)) return null;

    const sources: TileRecipeSource[] = [];
    for (let i = 0; i < obj.s.length; i++) {
      const row = obj.s[i];
      if (!Array.isArray(row) || row.length < 4) continue;
      const isUrl = row[0] === 'u';
      const isVideo = row[1] === 'v';
      const name = String(row[2] ?? `source-${i + 1}`);
      const path = String(row[3] ?? '');
      const fileSize = typeof row[4] === 'number' && Number.isFinite(row[4]) ? row[4] : undefined;
      const durationMs = typeof row[5] === 'number' && Number.isFinite(row[5]) ? row[5] : undefined;
      sources.push({
        id: `src-${i + 1}`,
        kind: isUrl ? 'url' : 'file',
        mediaType: isVideo ? 'video' : 'image',
        name,
        path,
        ...(isUrl ? { url: path } : { fileName: name, fileSize }),
        ...(durationMs !== undefined ? { durationMs } : {}),
      });
    }

    const tiles: TileRecipeEntry[] = [];
    for (const row of obj.p) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const srcIdx = Number(row[1]);
      if (!Number.isInteger(srcIdx) || srcIdx < 0 || srcIdx >= sources.length) continue;
      const isVideo = row[2] === 'v';
      tiles.push({
        name: String(row[0] ?? `牌-${tiles.length + 1}`),
        sourceId: `src-${srcIdx + 1}`,
        sourceType: isVideo ? 'video' : 'image',
        cropRect: {
          x: Number(row[3]),
          y: Number(row[4]),
          w: Number(row[5]),
          h: Number(row[6]),
        },
        ...(isVideo && typeof row[7] === 'number' && Number.isFinite(row[7])
          ? { videoTimeMs: Math.max(0, Math.round(row[7])) }
          : {}),
      });
    }

    const expanded = {
      format: 'shisensho-tile-recipe',
      version: 1,
      createdAt: typeof obj.d === 'string' ? obj.d : new Date().toISOString(),
      title: typeof obj.t === 'string' ? obj.t : 'クッキー記録レシピ',
      includesMediaData: false,
      sources,
      tiles,
    };

    const validated = parseTileRecipe(JSON.stringify(expanded));
    return validated.ok ? validated.recipe : null;
  } catch {
    return null;
  }
}

export function clearRecipeCookie(): void {
  clearChunkedCookie(RECIPE_COOKIE_PREFIX, 6);
}

