import type { BoardMode, DifficultyId, EndReason } from './engine';
import type { LayoutType } from './layouts';

export interface ScoreHistoryEntry {
  id: string;
  playedAt: string; // ISO string
  difficulty: DifficultyId;
  boardMode: BoardMode;
  layoutType: LayoutType;
  layoutLabel: string;
  secretMode: boolean;
  endReason: EndReason;
  score: number;
  pairsTaken: number;
  totalPairs: number;
  elapsedSec: number;
  helpUsed: number;
  undoUsed: number;
  mistakes: number;
  maxCombo: number;
  isNewBest: boolean;
}

export const SCORE_HISTORY_KEY = 'shisensho_history_v1';
export const MAX_HISTORY_ENTRIES = 100;

export function loadScoreHistory(): ScoreHistoryEntry[] {
  try {
    const raw = localStorage.getItem(SCORE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ScoreHistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.score === 'number' &&
        typeof item.difficulty === 'string',
    );
  } catch {
    return [];
  }
}

export function saveScoreHistory(entries: ScoreHistoryEntry[]): void {
  try {
    localStorage.setItem(SCORE_HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES)));
  } catch {
    // ignore storage errors
  }
}

export function appendScoreHistory(
  existing: ScoreHistoryEntry[],
  entry: ScoreHistoryEntry,
): ScoreHistoryEntry[] {
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  saveScoreHistory(next);
  return next;
}

export function clearScoreHistory(): void {
  try {
    localStorage.removeItem(SCORE_HISTORY_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatPlayedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}
