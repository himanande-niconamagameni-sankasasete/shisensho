import type { DifficultyId } from './engine';

export interface DifficultyStats {
  highScore: number;
  playCount: number;
  clearCount: number;
  bestTimeSec?: number;
}

export type DifficultyStatsMap = Record<DifficultyId, DifficultyStats>;

export const DIFF_STATS_COOKIE_KEY = 'shisensho_diff_stats_v1';
export const BEST_RECORDS_COOKIE_PREFIX = 'shisensho_best_v2';
export const RECIPE_COOKIE_PREFIX = 'shisensho_recipe_v1';

const SAFE_CHUNK_BYTES = 3200;
const DEFAULT_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year

function canUseDocumentCookie(): boolean {
  return typeof document !== 'undefined' && typeof document.cookie === 'string';
}

export function getCookie(name: string): string | null {
  if (!canUseDocumentCookie()) return null;
  const target = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      const raw = trimmed.slice(target.length);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

/**
 * Sets a browser cookie with SameSite=Lax; if the browser rejects it (e.g. cross-origin HTTPS iframe),
 * retries with SameSite=None; Secure. Returns true if the cookie is readable back.
 */
export function setCookie(name: string, value: string, maxAgeSec = DEFAULT_MAX_AGE_SEC): boolean {
  if (!canUseDocumentCookie()) return false;
  const encodedName = encodeURIComponent(name);
  const encodedVal = encodeURIComponent(value);
  if (encodedName.length + encodedVal.length + 1 > 3950) {
    return false;
  }

  document.cookie = `${encodedName}=${encodedVal}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
  if (getCookie(name) === value) return true;

  if (typeof location !== 'undefined' && location.protocol === 'https:') {
    document.cookie = `${encodedName}=${encodedVal}; path=/; max-age=${maxAgeSec}; SameSite=None; Secure`;
    return getCookie(name) === value;
  }
  return false;
}

export function deleteCookie(name: string): void {
  if (!canUseDocumentCookie()) return;
  const encodedName = encodeURIComponent(name);
  document.cookie = `${encodedName}=; path=/; max-age=0; SameSite=Lax`;
  if (typeof location !== 'undefined' && location.protocol === 'https:') {
    document.cookie = `${encodedName}=; path=/; max-age=0; SameSite=None; Secure`;
  }
}

/**
 * Splits a string safely across up to `maxChunks` cookies by URI-encoded length.
 */
export function setChunkedCookie(
  prefix: string,
  value: string,
  maxChunks = 5,
): { saved: boolean; chunks: number; encodedBytes: number } {
  const encoded = encodeURIComponent(value);
  const encodedBytes = encoded.length;
  const chunks: string[] = [];

  for (let i = 0; i < encoded.length; i += SAFE_CHUNK_BYTES) {
    let slice = encoded.slice(i, i + SAFE_CHUNK_BYTES);
    // Avoid splitting inside a percent-encoded triplet (%XX)
    const lastPct = slice.lastIndexOf('%');
    if (lastPct >= slice.length - 2 && i + slice.length < encoded.length) {
      slice = slice.slice(0, lastPct);
      i -= SAFE_CHUNK_BYTES - slice.length;
    }
    chunks.push(slice);
    if (chunks.length > maxChunks) {
      return { saved: false, chunks: chunks.length, encodedBytes };
    }
  }

  clearChunkedCookie(prefix, maxChunks);

  const countOk = setCookie(`${prefix}_n`, String(chunks.length));
  if (!countOk) {
    return { saved: false, chunks: chunks.length, encodedBytes };
  }

  const maxAgeSec = DEFAULT_MAX_AGE_SEC;
  let allOk = true;
  for (let idx = 0; idx < chunks.length; idx++) {
    const cname = `${encodeURIComponent(`${prefix}_${idx}`)}`;
    document.cookie = `${cname}=${chunks[idx]}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
    if (
      typeof location !== 'undefined' &&
      location.protocol === 'https:' &&
      !document.cookie.includes(`${cname}=`)
    ) {
      document.cookie = `${cname}=${chunks[idx]}; path=/; max-age=${maxAgeSec}; SameSite=None; Secure`;
    }
    if (!document.cookie.includes(`${cname}=`)) {
      allOk = false;
    }
  }

  if (!allOk) {
    clearChunkedCookie(prefix, maxChunks);
    return { saved: false, chunks: chunks.length, encodedBytes };
  }

  return { saved: true, chunks: chunks.length, encodedBytes };
}

export function getChunkedCookie(prefix: string): string | null {
  const countRaw = getCookie(`${prefix}_n`);
  if (!countRaw) return null;
  const count = Math.floor(Number(countRaw));
  if (!Number.isFinite(count) || count <= 0 || count > 10) return null;

  let encoded = '';
  for (let idx = 0; idx < count; idx++) {
    const cname = `${encodeURIComponent(`${prefix}_${idx}`)}=`;
    const parts = document.cookie.split(';');
    let found: string | null = null;
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(cname)) {
        found = trimmed.slice(cname.length);
        break;
      }
    }
    if (found === null) return null;
    encoded += found;
  }

  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

export function clearChunkedCookie(prefix: string, maxChunks = 6): void {
  deleteCookie(`${prefix}_n`);
  for (let idx = 0; idx < maxChunks; idx++) {
    deleteCookie(`${prefix}_${idx}`);
  }
}

export function createEmptyDifficultyStats(): DifficultyStatsMap {
  return {
    easy: { highScore: 0, playCount: 0, clearCount: 0 },
    normal: { highScore: 0, playCount: 0, clearCount: 0 },
    hard: { highScore: 0, playCount: 0, clearCount: 0 },
    master: { highScore: 0, playCount: 0, clearCount: 0 },
  };
}

export function loadDifficultyStatsFromCookie(): DifficultyStatsMap {
  const base = createEmptyDifficultyStats();
  try {
    const raw =
      getCookie(DIFF_STATS_COOKIE_KEY) ??
      (typeof localStorage !== 'undefined' ? localStorage.getItem(DIFF_STATS_COOKIE_KEY) : null);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Record<DifficultyId, number[]>>;
    for (const id of ['easy', 'normal', 'hard', 'master'] as const) {
      const arr = parsed[id];
      if (!Array.isArray(arr)) continue;
      const highScore = typeof arr[0] === 'number' && Number.isFinite(arr[0]) ? Math.max(0, Math.round(arr[0])) : 0;
      const playCount = typeof arr[1] === 'number' && Number.isFinite(arr[1]) ? Math.max(0, Math.floor(arr[1])) : 0;
      const clearCount = typeof arr[2] === 'number' && Number.isFinite(arr[2]) ? Math.max(0, Math.floor(arr[2])) : 0;
      const bestTimeSec =
        typeof arr[3] === 'number' && Number.isFinite(arr[3]) && arr[3] > 0
          ? Math.round(arr[3])
          : undefined;
      base[id] = { highScore, playCount, clearCount, bestTimeSec };
    }
  } catch {
    // ignore corrupt cookie data
  }
  return base;
}

export function saveDifficultyStatsToCookie(stats: DifficultyStatsMap): boolean {
  const compact: Record<DifficultyId, (number | null)[]> = {
    easy: [
      stats.easy.highScore,
      stats.easy.playCount,
      stats.easy.clearCount,
      stats.easy.bestTimeSec ?? null,
    ],
    normal: [
      stats.normal.highScore,
      stats.normal.playCount,
      stats.normal.clearCount,
      stats.normal.bestTimeSec ?? null,
    ],
    hard: [
      stats.hard.highScore,
      stats.hard.playCount,
      stats.hard.clearCount,
      stats.hard.bestTimeSec ?? null,
    ],
    master: [
      stats.master.highScore,
      stats.master.playCount,
      stats.master.clearCount,
      stats.master.bestTimeSec ?? null,
    ],
  };
  const json = JSON.stringify(compact);
  const ok = setCookie(DIFF_STATS_COOKIE_KEY, json);
  // Mirror to localStorage only as safety fallback (e.g. if user disables cookies in preview iframe)
  try {
    localStorage.setItem(DIFF_STATS_COOKIE_KEY, json);
  } catch {
    // ignore storage errors
  }
  return ok;
}
