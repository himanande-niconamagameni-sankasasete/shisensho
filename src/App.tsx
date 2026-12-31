/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Flag,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ActiveTileStrip } from './components/ActiveTileStrip';
import { BoardView } from './components/BoardView';
import { ReviewScreen } from './components/ReviewScreen';
import { ScoreboardModal } from './components/ScoreboardModal';
import { BestRecord, SetupScreen, getRecordKey } from './components/SetupScreen';
import {
  ConnectionPath,
  Coord,
  EndReason,
  GameSettings,
  MoveOption,
  MoveRecord,
  ScoreBreakdown,
  calculateMoveSpeedBonus,
  calculateScore,
  calculateSingleMistakePenalty,
  calculateTotalMistakePenalty,
  formatTime,
  getDifficultyConfig,
} from './game/engine';
import {
  LayeredBoard,
  cloneLayeredBoard,
  countRemainingTiles3D,
  findAllValidMoves3D,
  findBestSolution3D,
  findConnectionPath3D,
  generateLayeredGame,
  getTileCounts3D,
  isCellExposed,
  sameCoord3D,
} from './game/layeredEngine';
import {
  BEST_RECORDS_COOKIE_PREFIX,
  DifficultyStatsMap,
  getChunkedCookie,
  loadDifficultyStatsFromCookie,
  saveDifficultyStatsToCookie,
  setChunkedCookie,
} from './game/cookies';
import { LayoutConfig, PyramidStackingMode, formatLayoutLabel } from './game/layouts';
import { CustomTileItem, MediaSource } from './game/mediaExtractor';
import {
  ScoreHistoryEntry,
  appendScoreHistory,
  clearScoreHistory,
  loadScoreHistory,
} from './game/scoreHistory';
import { soundEngine } from './game/sound';

type AppPhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'REVIEW';

const SETTINGS_KEY = 'shisensho_settings_v2';
const BEST_KEY = 'shisensho_best_v2';
const MUTE_KEY = 'shisensho_muted_v1';
const STRIP_SIZE_KEY = 'shisensho_strip_size_v1';

const DEFAULT_SETTINGS: GameSettings = {
  difficulty: 'normal',
  boardMode: 'solvable',
  timeLimitSec: 420,
  moveTimeLimitSec: null,
  helpLimit: 5,
  helpCooldownSec: 5,
  mistakeEscalation: true,
  mistakeCooldownSec: 1,
  mistakeLimit: null,
  layoutType: 'standard',
  clusterCount: 2,
  pyramidLayers: 3,
  pyramidStacking: 'imozumi',
  dimCoveredTilesUmazumi: true,
  secretMode: false,
  showTileStrip: false,
};

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      difficulty:
        parsed.difficulty && ['easy', 'normal', 'hard', 'master'].includes(parsed.difficulty)
          ? parsed.difficulty
          : DEFAULT_SETTINGS.difficulty,
      boardMode:
        parsed.boardMode === 'deadlock' || parsed.boardMode === 'solvable'
          ? parsed.boardMode
          : DEFAULT_SETTINGS.boardMode,
      timeLimitSec:
        parsed.timeLimitSec === null ||
        (typeof parsed.timeLimitSec === 'number' && parsed.timeLimitSec >= 1)
          ? parsed.timeLimitSec === null
            ? null
            : Math.min(10800, Math.floor(parsed.timeLimitSec))
          : DEFAULT_SETTINGS.timeLimitSec,
      moveTimeLimitSec:
        parsed.moveTimeLimitSec === null ||
        (typeof parsed.moveTimeLimitSec === 'number' && parsed.moveTimeLimitSec >= 1)
          ? Math.min(300, Math.floor(parsed.moveTimeLimitSec ?? 0)) || null
          : DEFAULT_SETTINGS.moveTimeLimitSec,
      helpLimit:
        parsed.helpLimit === null ||
        (typeof parsed.helpLimit === 'number' && parsed.helpLimit >= 0)
          ? parsed.helpLimit === null
            ? null
            : Math.min(999, Math.floor(parsed.helpLimit))
          : DEFAULT_SETTINGS.helpLimit,
      helpCooldownSec:
        typeof parsed.helpCooldownSec === 'number' && parsed.helpCooldownSec >= 0
          ? Math.min(120, parsed.helpCooldownSec)
          : DEFAULT_SETTINGS.helpCooldownSec,
      mistakeEscalation:
        typeof parsed.mistakeEscalation === 'boolean'
          ? parsed.mistakeEscalation
          : DEFAULT_SETTINGS.mistakeEscalation,
      mistakeCooldownSec:
        typeof parsed.mistakeCooldownSec === 'number' && parsed.mistakeCooldownSec >= 0
          ? Math.min(30, parsed.mistakeCooldownSec)
          : DEFAULT_SETTINGS.mistakeCooldownSec,
      mistakeLimit:
        parsed.mistakeLimit === null ||
        (typeof parsed.mistakeLimit === 'number' && parsed.mistakeLimit >= 1)
          ? Math.min(99, Math.floor(parsed.mistakeLimit ?? 0)) || null
          : DEFAULT_SETTINGS.mistakeLimit,
      layoutType:
        parsed.layoutType &&
        ['standard', 'clusters', 'pyramid', 'clusters_pyramid'].includes(parsed.layoutType)
          ? parsed.layoutType
          : DEFAULT_SETTINGS.layoutType,
      clusterCount:
        parsed.clusterCount && [2, 3, 4].includes(parsed.clusterCount)
          ? parsed.clusterCount
          : DEFAULT_SETTINGS.clusterCount,
      pyramidLayers:
        parsed.pyramidLayers && [2, 3, 4, 5].includes(parsed.pyramidLayers)
          ? parsed.pyramidLayers
          : DEFAULT_SETTINGS.pyramidLayers,
      pyramidStacking:
        parsed.pyramidStacking === 'umazumi' || parsed.pyramidStacking === 'imozumi'
          ? parsed.pyramidStacking
          : DEFAULT_SETTINGS.pyramidStacking,
      dimCoveredTilesUmazumi:
        typeof parsed.dimCoveredTilesUmazumi === 'boolean'
          ? parsed.dimCoveredTilesUmazumi
          : DEFAULT_SETTINGS.dimCoveredTilesUmazumi,
      // Do not auto-restore secretMode ON across reloads because uploaded media stays in memory only
      secretMode: false,
      showTileStrip:
        typeof parsed.showTileStrip === 'boolean'
          ? parsed.showTileStrip
          : DEFAULT_SETTINGS.showTileStrip,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadBestRecords(): Record<string, BestRecord> {
  try {
    const raw = getChunkedCookie(BEST_RECORDS_COOKIE_PREFIX) ?? localStorage.getItem(BEST_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, BestRecord>;
  } catch {
    return {};
  }
}

function loadMergedDifficultyStats(records: Record<string, BestRecord>): DifficultyStatsMap {
  const stats = loadDifficultyStatsFromCookie();
  // Merge any higher scores from legacy localStorage bestRecords so prior scores are never lost
  for (const [key, rec] of Object.entries(records)) {
    const prefix = key.split('_')[0] as 'easy' | 'normal' | 'hard' | 'master';
    if (!(prefix in stats) || !rec) continue;
    if (rec.highScore > stats[prefix].highScore) {
      stats[prefix].highScore = rec.highScore;
    }
    if (
      rec.bestTimeSec !== undefined &&
      (stats[prefix].bestTimeSec === undefined || rec.bestTimeSec < stats[prefix].bestTimeSec!)
    ) {
      stats[prefix].bestTimeSec = rec.bestTimeSec;
    }
    if (stats[prefix].playCount === 0 && rec.playCount && rec.playCount > 0) {
      stats[prefix].playCount += rec.playCount;
    }
  }
  return stats;
}

const FELT_BG_URL = '/src/assets/images/mahjong_table_felt_1798586331184.jpg';

export default function App() {
  const [phase, setPhase] = useState<AppPhase>('TITLE');
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [bestRecords, setBestRecords] = useState<Record<string, BestRecord>>(loadBestRecords);
  const [difficultyStats, setDifficultyStats] = useState<DifficultyStatsMap>(() =>
    loadMergedDifficultyStats(loadBestRecords()),
  );
  const [scoreHistory, setScoreHistory] = useState<ScoreHistoryEntry[]>(loadScoreHistory);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [previousModeHighScore, setPreviousModeHighScore] = useState<number | null>(null);
  const [previousDifficultyHighScore, setPreviousDifficultyHighScore] = useState<number | null>(null);
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Secret mode uploaded/URL media sources (kept in memory only, never persisted to localStorage)
  const [secretSources, setSecretSources] = useState<MediaSource[]>([]);
  const [customTiles, setCustomTiles] = useState<CustomTileItem[]>([]);
  const [secretTargetCount, setSecretTargetCount] = useState<number>(12);
  const [tileStripSizePx, setTileStripSizePx] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STRIP_SIZE_KEY));
      if (Number.isFinite(saved) && saved >= 28 && saved <= 128) return Math.round(saved);
    } catch {
      // ignore storage errors
    }
    return 44;
  });

  // Active game board & history (unified LayeredBoard[z][r][c])
  const [initialBoard, setInitialBoard] = useState<LayeredBoard>([]);
  const [board, setBoard] = useState<LayeredBoard>([]);
  const [usedTileIds, setUsedTileIds] = useState<number[]>([]);
  const [totalPairsState, setTotalPairsState] = useState(0);
  const [activeLayoutLabel, setActiveLayoutLabel] = useState('通常フラット');
  const [activeStackingMode, setActiveStackingMode] = useState<PyramidStackingMode>('imozumi');
  const [activeCustomTiles, setActiveCustomTiles] = useState<CustomTileItem[] | null>(null);
  const [highlightedTileId, setHighlightedTileId] = useState<number | null>(null);
  const [initialSolution, setInitialSolution] = useState<MoveOption[]>([]);
  const [maxAchievablePairs, setMaxAchievablePairs] = useState(0);
  const [isFullClearable, setIsFullClearable] = useState(true);
  const [isExactMax, setIsExactMax] = useState(true);
  const [history, setHistory] = useState<MoveRecord[]>([]);
  const [selected, setSelected] = useState<Coord | null>(null);

  // Visual path feedback
  const [activePath, setActivePath] = useState<ConnectionPath | null>(null);
  const [hintPair, setHintPair] = useState<{ a: Coord; b: Coord; path: ConnectionPath } | null>(null);
  const [mismatchPair, setMismatchPair] = useState<[Coord, Coord] | null>(null);
  const [deadlockOpen, setDeadlockOpen] = useState(false);

  // Timers & counters
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeTimeLimitSec, setActiveTimeLimitSec] = useState<number | null>(null);
  const [activeMoveTimeLimitSec, setActiveMoveTimeLimitSec] = useState<number | null>(null);
  const [moveElapsedSec, setMoveElapsedSec] = useState(0);
  const [helpUsedCount, setHelpUsedCount] = useState(0);
  const [undoUsedCount, setUndoUsedCount] = useState(0);
  const [helpCooldownRemaining, setHelpCooldownRemaining] = useState(0);
  const [mistakeCooldownRemaining, setMistakeCooldownRemaining] = useState(0);
  const [mistakesCount, setMistakesCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [lastMatchAtSec, setLastMatchAtSec] = useState<number | null>(null);

  // End/review state
  const [endReason, setEndReason] = useState<EndReason>('cleared');
  const [currentStateSolution, setCurrentStateSolution] = useState<MoveOption[] | null>(null);
  const [scoreBreakdown, setScoreBreakdown] = useState<ScoreBreakdown>({
    tileScore: 0,
    tilesTaken: 0,
    pairsTaken: 0,
    totalPairs: 0,
    scoreMultiplier: 1.25,
    difficultyBonus: 0,
    modeBonusApplied: false,
    clearBonus: 0,
    timeBonus: 0,
    timeBonusLabel: '',
    moveTimeLimitSec: null,
    moveSpeedBonus: 0,
    maxReachBonus: 0,
    undoUsedCount: 0,
    undoPenalty: 0,
    helpUsedCount: 0,
    helpPenalty: 0,
    mistakeCount: 0,
    mistakeEscalation: true,
    mistakePenalty: 0,
    totalScore: 0,
    parTimeSec: 360,
  });
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [isNewBestTime, setIsNewBestTime] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const matchTimerRef = useRef<number | null>(null);
  const mismatchTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const elapsedSecRef = useRef(0);

  useEffect(() => {
    elapsedSecRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    soundEngine.setMuted(muted);
    try {
      localStorage.setItem(MUTE_KEY, String(muted));
    } catch {
      // ignore storage errors
    }
  }, [muted]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STRIP_SIZE_KEY, String(tileStripSizePx));
    } catch {
      // ignore storage errors
    }
  }, [tileStripSizePx]);

  const showToast = useCallback((msg: string, durationMs = 2200) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const clearFeedbackTimers = useCallback(() => {
    if (matchTimerRef.current !== null) {
      window.clearTimeout(matchTimerRef.current);
      matchTimerRef.current = null;
    }
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    busyRef.current = false;
  }, []);

  const finishGame = useCallback(
    (
      reason: EndReason,
      finalElapsed: number,
      finalBoard: LayeredBoard,
      finalHelpUsed: number,
      finalHistory: MoveRecord[],
      overrideMistakeCount?: number,
    ) => {
      clearFeedbackTimers();
      setEndReason(reason);
      setHintPair(null);
      setSelected(null);
      setActivePath(null);
      setDeadlockOpen(false);
      setMistakeCooldownRemaining(0);
      setHighlightedTileId(null);

      const totalPairs = totalPairsState;
      const pairsTaken = finalHistory.length;

      let nextMaxPairs = maxAchievablePairs;
      let nextIsFull = isFullClearable;
      let nextSolution = initialSolution;
      if (pairsTaken > nextMaxPairs) {
        nextMaxPairs = pairsTaken;
        nextSolution = finalHistory.map((r) => ({
          a: r.a,
          b: r.b,
          tileId: r.tileId,
          path: r.path,
        }));
        if (pairsTaken === totalPairs) {
          nextIsFull = true;
        }
        setMaxAchievablePairs(nextMaxPairs);
        setIsFullClearable(nextIsFull);
        setInitialSolution(nextSolution);
      }

      if (reason === 'cleared') {
        soundEngine.playClear();
        setCurrentStateSolution(null);
      } else {
        soundEngine.playGameOver();
        if (reason !== 'deadlock' && countRemainingTiles3D(finalBoard) > 0) {
          const solved = findBestSolution3D(finalBoard, 3200, 16, activeStackingMode);
          setCurrentStateSolution(solved.bestMoves.length > 0 ? solved.bestMoves : null);
          const combinedLen = pairsTaken + solved.bestMoves.length;
          if (combinedLen > nextMaxPairs) {
            nextMaxPairs = combinedLen;
            nextSolution = finalHistory
              .map((r) => ({ a: r.a, b: r.b, tileId: r.tileId, path: r.path }))
              .concat(solved.bestMoves);
            if (combinedLen === totalPairs) nextIsFull = true;
            setMaxAchievablePairs(nextMaxPairs);
            setIsFullClearable(nextIsFull);
            setInitialSolution(nextSolution);
          }
        } else {
          setCurrentStateSolution(null);
        }
      }

      const moveSpeedBonusSum = finalHistory.reduce((acc, r) => acc + (r.moveBonus ?? 0), 0);
      const finalMistakes = overrideMistakeCount ?? mistakesCount;
      const breakdown = calculateScore({
        difficulty: settings.difficulty,
        boardMode: settings.boardMode,
        endReason: reason,
        pairsTaken,
        totalPairs,
        elapsedSec: finalElapsed,
        maxAchievablePairs: nextMaxPairs,
        undoUsedCount,
        helpUsedCount: finalHelpUsed,
        mistakeCount: finalMistakes,
        mistakeEscalation: settings.mistakeEscalation,
        moveTimeLimitSec: activeMoveTimeLimitSec,
        moveSpeedBonus: moveSpeedBonusSum,
      });
      setScoreBreakdown(breakdown);

      // Update per-(difficulty, boardMode, layoutType, secret) records
      const key = getRecordKey(
        settings.difficulty,
        settings.boardMode,
        settings.layoutType,
        Boolean(activeCustomTiles),
        activeStackingMode,
      );
      const existing = bestRecords[key];
      const newHighScore = !existing || breakdown.totalScore > existing.highScore;
      const newBestTime =
        reason === 'cleared' &&
        (!existing || existing.bestTimeSec === undefined || finalElapsed < existing.bestTimeSec);

      // Snapshot previous high scores BEFORE updating records so ReviewScreen shows true comparison
      const diffId = settings.difficulty;
      const prevDiffStat = difficultyStats[diffId];
      setPreviousModeHighScore(existing ? existing.highScore : null);
      setPreviousDifficultyHighScore(prevDiffStat.playCount > 0 ? prevDiffStat.highScore : null);

      setIsNewHighScore(newHighScore);
      setIsNewBestTime(newBestTime);

      // Always increment playCount and update per-mode & per-difficulty stats in cookies
      const updatedRecord: BestRecord = {
        highScore: Math.max(existing?.highScore ?? 0, breakdown.totalScore),
        bestTimeSec:
          reason === 'cleared'
            ? existing?.bestTimeSec !== undefined
              ? Math.min(existing.bestTimeSec, Math.round(finalElapsed))
              : Math.round(finalElapsed)
            : existing?.bestTimeSec,
        bestPairs: Math.max(existing?.bestPairs ?? 0, pairsTaken),
        helpUsed: newHighScore ? finalHelpUsed : (existing?.helpUsed ?? finalHelpUsed),
        playCount: (existing?.playCount ?? 0) + 1,
        date: new Date().toISOString().slice(0, 10),
      };
      const updatedAll = { ...bestRecords, [key]: updatedRecord };
      setBestRecords(updatedAll);
      const serializedRecords = JSON.stringify(updatedAll);
      try {
        localStorage.setItem(BEST_KEY, serializedRecords);
      } catch {
        // ignore storage errors
      }
      setChunkedCookie(BEST_RECORDS_COOKIE_PREFIX, serializedRecords, 4);

      const updatedDiffStats: DifficultyStatsMap = {
        ...difficultyStats,
        [diffId]: {
          highScore: Math.max(prevDiffStat.highScore, breakdown.totalScore),
          playCount: prevDiffStat.playCount + 1,
          clearCount: prevDiffStat.clearCount + (reason === 'cleared' ? 1 : 0),
          bestTimeSec:
            reason === 'cleared'
              ? prevDiffStat.bestTimeSec !== undefined
                ? Math.min(prevDiffStat.bestTimeSec, Math.round(finalElapsed))
                : Math.round(finalElapsed)
              : prevDiffStat.bestTimeSec,
        },
      };
      setDifficultyStats(updatedDiffStats);
      saveDifficultyStatsToCookie(updatedDiffStats);

      // Append result entry to Scoreboard history
      const entry: ScoreHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        playedAt: new Date().toISOString(),
        difficulty: diffId,
        boardMode: settings.boardMode,
        layoutType: settings.layoutType,
        layoutLabel: activeLayoutLabel,
        secretMode: Boolean(activeCustomTiles),
        endReason: reason,
        score: breakdown.totalScore,
        pairsTaken,
        totalPairs,
        elapsedSec: Math.round(finalElapsed),
        helpUsed: finalHelpUsed,
        undoUsed: undoUsedCount,
        mistakes: finalMistakes,
        maxCombo,
        isNewBest: newHighScore,
      };
      setScoreHistory((prev) => appendScoreHistory(prev, entry));

      setPhase('REVIEW');
    },
    [
      activeCustomTiles,
      activeLayoutLabel,
      activeMoveTimeLimitSec,
      activeStackingMode,
      bestRecords,
      clearFeedbackTimers,
      difficultyStats,
      initialSolution,
      isFullClearable,
      maxAchievablePairs,
      maxCombo,
      mistakesCount,
      settings.boardMode,
      settings.difficulty,
      settings.layoutType,
      settings.mistakeEscalation,
      totalPairsState,
      undoUsedCount,
    ],
  );

  const startNewGame = useCallback(
    (cfg: GameSettings = settings) => {
      const useSecret = cfg.secretMode && customTiles.length >= 2;
      if (cfg.secretMode && !useSecret) {
        showToast('画像または動画から2種以上の牌を作成してください');
        return;
      }

      clearFeedbackTimers();
      const layoutCfg: LayoutConfig = {
        type: cfg.layoutType,
        clusterCount: cfg.clusterCount,
        pyramidLayers: cfg.pyramidLayers,
        pyramidStacking: cfg.pyramidStacking,
      };
      const generated = generateLayeredGame(
        cfg.difficulty,
        cfg.boardMode,
        layoutCfg,
        useSecret ? customTiles.length : null,
      );

      setInitialBoard(cloneLayeredBoard(generated.board));
      setBoard(cloneLayeredBoard(generated.board));
      setUsedTileIds(generated.usedTileIds);
      setTotalPairsState(Math.floor(generated.totalCells / 2));
      setActiveLayoutLabel(generated.layoutLabel || formatLayoutLabel(layoutCfg));
      setActiveStackingMode(generated.stackingMode);
      setActiveCustomTiles(useSecret ? customTiles.slice() : null);
      setHighlightedTileId(null);
      setInitialSolution(generated.solution);
      setMaxAchievablePairs(generated.maxAchievablePairs);
      setIsFullClearable(generated.isFullClearable);
      setIsExactMax(generated.isExactMax);
      setHistory([]);
      setSelected(null);
      setActivePath(null);
      setHintPair(null);
      setMismatchPair(null);
      setDeadlockOpen(false);
      setElapsedSec(0);
      setActiveTimeLimitSec(cfg.timeLimitSec);
      setActiveMoveTimeLimitSec(cfg.moveTimeLimitSec);
      setMoveElapsedSec(0);
      setHelpUsedCount(0);
      setUndoUsedCount(0);
      setHelpCooldownRemaining(0);
      setMistakeCooldownRemaining(0);
      setMistakesCount(0);
      setCombo(0);
      setMaxCombo(0);
      setLastMatchAtSec(null);
      setCurrentStateSolution(null);
      setIsNewHighScore(false);
      setIsNewBestTime(false);
      setToast(null);
      setPhase('PLAYING');
    },
    [clearFeedbackTimers, customTiles, settings, showToast],
  );

  // Main game tick (elapsed time + per-move time limit + cooldowns)
  useEffect(() => {
    if (phase !== 'PLAYING' || deadlockOpen) return;
    let last = performance.now();
    let ended = false;
    const id = window.setInterval(() => {
      if (ended) return;
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;

      setElapsedSec((prev) => {
        const next = prev + dt;
        if (!ended && activeTimeLimitSec !== null && next >= activeTimeLimitSec) {
          ended = true;
          window.clearInterval(id);
          finishGame('timeout', activeTimeLimitSec, board, helpUsedCount, history);
          return activeTimeLimitSec;
        }
        return next;
      });

      if (activeMoveTimeLimitSec !== null && !busyRef.current) {
        setMoveElapsedSec((prev) => {
          const next = prev + dt;
          if (!ended && next >= activeMoveTimeLimitSec) {
            ended = true;
            window.clearInterval(id);
            finishGame('move_timeout', elapsedSecRef.current + dt, board, helpUsedCount, history);
            return activeMoveTimeLimitSec;
          }
          return next;
        });
      }

      setHelpCooldownRemaining((prev) => (prev > 0 ? Math.max(0, prev - dt) : 0));
      setMistakeCooldownRemaining((prev) => (prev > 0 ? Math.max(0, prev - dt) : 0));
    }, 100);

    return () => window.clearInterval(id);
  }, [
    phase,
    deadlockOpen,
    activeTimeLimitSec,
    activeMoveTimeLimitSec,
    board,
    helpUsedCount,
    history,
    finishGame,
  ]);

  const handleTileClick = useCallback(
    (coord: Coord) => {
      if (phase !== 'PLAYING' || deadlockOpen || busyRef.current || mistakeCooldownRemaining > 0) return;
      if (!isCellExposed(board, coord, activeStackingMode)) return;

      const z = coord.z ?? 0;
      const clickedTile = board[z]?.[coord.r]?.[coord.c];
      if (clickedTile === null || clickedTile === undefined) return;

      if (sameCoord3D(selected, coord)) {
        setSelected(null);
        soundEngine.playSelect();
        return;
      }

      if (!selected) {
        setSelected(coord);
        soundEngine.playSelect();
        return;
      }

      const path = findConnectionPath3D(board, selected, coord, false, undefined, activeStackingMode);
      if (path) {
        busyRef.current = true;
        const a = selected;
        const b = coord;
        const matchedHint = Boolean(
          hintPair &&
            ((sameCoord3D(hintPair.a, a) && sameCoord3D(hintPair.b, b)) ||
              (sameCoord3D(hintPair.a, b) && sameCoord3D(hintPair.b, a))),
        );

        const nextCombo = lastMatchAtSec !== null && elapsedSec - lastMatchAtSec <= 6 ? combo + 1 : 1;
        setCombo(nextCombo);
        setMaxCombo((prev) => Math.max(prev, nextCombo));
        setLastMatchAtSec(elapsedSec);
        soundEngine.playMatch(nextCombo);

        setSelected(null);
        setActivePath(path);
        setHintPair(null);

        const diffCfg = getDifficultyConfig(settings.difficulty);
        const currentMoveDuration = Math.round(moveElapsedSec * 10) / 10;
        const moveBonus = calculateMoveSpeedBonus(
          moveElapsedSec,
          activeMoveTimeLimitSec,
          diffCfg.scoreMultiplier,
        );

        const newRecord: MoveRecord = {
          step: history.length + 1,
          a,
          b,
          tileId: clickedTile,
          path,
          elapsedSec: Math.round(elapsedSec * 10) / 10,
          usedHelp: matchedHint,
          moveDurationSec: currentMoveDuration,
          moveBonus,
        };
        const nextHistory = [...history, newRecord];
        setMoveElapsedSec(0);

        matchTimerRef.current = window.setTimeout(() => {
          const nextBoard = cloneLayeredBoard(board);
          nextBoard[a.z ?? 0][a.r][a.c] = null;
          nextBoard[b.z ?? 0][b.r][b.c] = null;
          setBoard(nextBoard);
          setHistory(nextHistory);
          setActivePath(null);
          busyRef.current = false;
          matchTimerRef.current = null;

          if (highlightedTileId === clickedTile) {
            const leftForType = getTileCounts3D(nextBoard).get(clickedTile) ?? 0;
            if (leftForType === 0) setHighlightedTileId(null);
          }

          const remaining = countRemainingTiles3D(nextBoard);
          if (remaining === 0) {
            finishGame('cleared', elapsedSec, nextBoard, helpUsedCount, nextHistory);
          } else if (findAllValidMoves3D(nextBoard, activeStackingMode).length === 0) {
            soundEngine.playGameOver();
            setDeadlockOpen(true);
          }
        }, 210);
      } else {
        soundEngine.playMismatch();
        const nextMistakes = mistakesCount + 1;
        const diffCfg = getDifficultyConfig(settings.difficulty);
        const penaltyOnce = calculateSingleMistakePenalty(
          nextMistakes,
          diffCfg.scoreMultiplier,
          settings.mistakeEscalation,
        );

        setMistakesCount(nextMistakes);
        setCombo(0);
        setSelected(null);

        if (settings.mistakeLimit !== null && nextMistakes > settings.mistakeLimit) {
          showToast(`ミス上限（${settings.mistakeLimit}回）を超過しました`, 2000);
          finishGame('mistake_limit', elapsedSec, board, helpUsedCount, history, nextMistakes);
          return;
        }

        setMismatchPair([selected, coord]);
        if (mismatchTimerRef.current !== null) {
          window.clearTimeout(mismatchTimerRef.current);
        }
        mismatchTimerRef.current = window.setTimeout(() => {
          setMismatchPair(null);
          mismatchTimerRef.current = null;
        }, Math.max(260, Math.min(800, settings.mistakeCooldownSec * 1000)));

        if (settings.mistakeCooldownSec > 0) {
          setMistakeCooldownRemaining(settings.mistakeCooldownSec);
          showToast(
            `不一致（−${penaltyOnce}点 · ${settings.mistakeCooldownSec}秒間操作不可）`,
            Math.max(1500, settings.mistakeCooldownSec * 1000),
          );
        } else {
          showToast(`不一致（−${penaltyOnce}点）`, 1400);
        }
      }
    },
    [
      phase,
      deadlockOpen,
      mistakeCooldownRemaining,
      board,
      activeStackingMode,
      selected,
      hintPair,
      lastMatchAtSec,
      elapsedSec,
      moveElapsedSec,
      activeMoveTimeLimitSec,
      mistakesCount,
      highlightedTileId,
      settings.difficulty,
      settings.mistakeEscalation,
      settings.mistakeCooldownSec,
      settings.mistakeLimit,
      combo,
      history,
      helpUsedCount,
      showToast,
      finishGame,
    ],
  );

  const handleUseHelp = useCallback(() => {
    if (phase !== 'PLAYING' || deadlockOpen || busyRef.current) return;
    if (settings.helpLimit === 0) return;
    if (settings.helpLimit !== null && helpUsedCount >= settings.helpLimit) {
      showToast('ヘルプの残り回数がありません');
      return;
    }
    if (helpCooldownRemaining > 0) return;

    const moves = findAllValidMoves3D(board, activeStackingMode);
    if (moves.length === 0) {
      setDeadlockOpen(true);
      return;
    }

    let chosen: MoveOption = moves[0];
    const best = findBestSolution3D(board, 2000, 12, activeStackingMode);
    if (best.bestMoves.length > 0) {
      chosen = best.bestMoves[0];
    } else {
      chosen = [...moves].sort((m1, m2) => m1.path.turns - m2.path.turns || m1.path.length - m2.path.length)[0];
    }

    const diffCfg = getDifficultyConfig(settings.difficulty);
    const helpPenaltyOnce = Math.round(500 * diffCfg.scoreMultiplier);
    setHintPair({ a: chosen.a, b: chosen.b, path: chosen.path });
    setSelected(null);
    setHelpUsedCount((c) => c + 1);
    setHelpCooldownRemaining(settings.helpCooldownSec);
    soundEngine.playHelp();
    if (settings.helpCooldownSec > 0) {
      showToast(`ヘルプ表示（−${helpPenaltyOnce}点 · 待機 ${settings.helpCooldownSec}秒）`, 2200);
    } else {
      showToast(`ヘルプ表示（−${helpPenaltyOnce}点）`, 1800);
    }
  }, [phase, deadlockOpen, settings.difficulty, settings.helpLimit, settings.helpCooldownSec, helpUsedCount, helpCooldownRemaining, board, showToast]);

  const handleUndo = useCallback(() => {
    if (phase !== 'PLAYING' || busyRef.current || history.length === 0) return;
    const lastMove = history[history.length - 1];
    const nextBoard = cloneLayeredBoard(board);
    nextBoard[lastMove.a.z ?? 0][lastMove.a.r][lastMove.a.c] = lastMove.tileId;
    nextBoard[lastMove.b.z ?? 0][lastMove.b.r][lastMove.b.c] = lastMove.tileId;
    const diffCfg = getDifficultyConfig(settings.difficulty);
    const undoPenaltyOnce = Math.round(200 * diffCfg.scoreMultiplier);
    setBoard(nextBoard);
    setHistory((prev) => prev.slice(0, -1));
    setUndoUsedCount((u) => u + 1);
    setMoveElapsedSec(0);
    setSelected(null);
    setHintPair(null);
    setActivePath(null);
    setDeadlockOpen(false);
    setCombo(0);
    soundEngine.playUndo();
    showToast(`一手戻しました（−${undoPenaltyOnce}点）`, 1600);
  }, [phase, history, board, settings.difficulty, showToast]);

  const handleAddTime = useCallback(
    (deltaSec: number) => {
      setActiveTimeLimitSec((prev) => (prev === null ? null : prev + deltaSec));
      showToast(`制限時間を +${deltaSec}秒 延長しました`, 1600);
    },
    [showToast],
  );

  const handleSetUnlimitedTime = useCallback(() => {
    setActiveTimeLimitSec(null);
    showToast('制限時間を無制限に切り替えました', 1800);
  }, [showToast]);

  const handleToggleHighlight = useCallback((tileId: number) => {
    setHighlightedTileId((prev) => (prev === tileId ? null : tileId));
  }, []);

  useEffect(() => {
    if (phase !== 'PLAYING' && phase !== 'PAUSED') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'p') {
        setPhase((prev) => (prev === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
      } else if (phase === 'PLAYING') {
        if (key === 'h') {
          handleUseHelp();
        } else if (key === 'z') {
          handleUndo();
        } else if (key === 'escape') {
          setSelected(null);
          setHighlightedTileId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleUseHelp, handleUndo]);

  const tileCounts = useMemo(() => getTileCounts3D(board), [board]);
  const showStripInGame = Boolean(activeCustomTiles) || settings.showTileStrip;

  const diff = getDifficultyConfig(settings.difficulty);
  const totalPairs = totalPairsState;
  const remainingPairs = Math.max(0, totalPairs - history.length);
  const liveMoveBonus = history.reduce((acc, r) => acc + (r.moveBonus ?? 0), 0);
  const liveUndoPenalty = Math.round(undoUsedCount * 200 * diff.scoreMultiplier);
  const liveHelpPenalty = Math.round(helpUsedCount * 500 * diff.scoreMultiplier);
  const liveMistakePenalty = calculateTotalMistakePenalty(
    mistakesCount,
    diff.scoreMultiplier,
    settings.mistakeEscalation,
  );
  const liveTileScore = Math.max(
    0,
    history.length * 2 * 100 + liveMoveBonus - liveUndoPenalty - liveHelpPenalty - liveMistakePenalty,
  );
  const mistakeCooldownPct =
    settings.mistakeCooldownSec > 0
      ? Math.max(0, Math.min(100, (mistakeCooldownRemaining / settings.mistakeCooldownSec) * 100))
      : 0;
  const isAtMistakeLimit = settings.mistakeLimit !== null && mistakesCount >= settings.mistakeLimit;
  const moveTimeLeft =
    activeMoveTimeLimitSec !== null ? Math.max(0, activeMoveTimeLimitSec - moveElapsedSec) : null;
  const moveTimePct =
    activeMoveTimeLimitSec !== null && moveTimeLeft !== null
      ? Math.max(0, Math.min(100, (moveTimeLeft / activeMoveTimeLimitSec) * 100))
      : 0;
  const isMoveTimeLow =
    moveTimeLeft !== null &&
    activeMoveTimeLimitSec !== null &&
    (moveTimeLeft <= 5 || moveTimeLeft / activeMoveTimeLimitSec <= 0.3);
  const timeLeft = activeTimeLimitSec !== null ? Math.max(0, activeTimeLimitSec - elapsedSec) : null;
  const isTimeLow = timeLeft !== null && timeLeft <= 30;
  const helpRemaining = settings.helpLimit === null ? null : Math.max(0, settings.helpLimit - helpUsedCount);
  const helpCooldownCeil = Math.ceil(helpCooldownRemaining);
  const helpCooldownPct =
    settings.helpCooldownSec > 0
      ? Math.min(100, (helpCooldownRemaining / settings.helpCooldownSec) * 100)
      : 0;
  const helpDisabled =
    settings.helpLimit === 0 ||
    (helpRemaining !== null && helpRemaining <= 0) ||
    helpCooldownRemaining > 0;

  return (
    <div
      className="min-h-screen w-full relative overflow-x-hidden flex flex-col"
      style={{
        backgroundColor: '#0e3326',
        backgroundImage: `radial-gradient(circle at 50% 35%, rgba(28, 94, 70, 0.55) 0%, rgba(10, 38, 28, 0.92) 85%), url("${FELT_BG_URL}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
      }}
    >
      {/* Top Bar */}
      <header className="relative z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/10 bg-[#081f17]/75 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => {
            if (phase === 'PLAYING') {
              setPhase('PAUSED');
            } else {
              clearFeedbackTimers();
              setPhase('TITLE');
            }
          }}
          className="text-lg font-bold tracking-[0.18em] text-[#F7F1E3] whitespace-nowrap shrink-0 hover:text-amber-200 transition-colors"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          四川省
        </button>

        {/* Center Info */}
        <div className="hidden sm:flex items-center gap-3 text-xs text-emerald-100/75 tabular-nums whitespace-nowrap">
          {phase === 'PLAYING' || phase === 'PAUSED' ? (
            <>
              {activeCustomTiles && (
                <>
                  <span className="text-amber-300 font-semibold">裏モード</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{diff.label}</span>
              <span aria-hidden="true">·</span>
              <span>{activeLayoutLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{settings.boardMode === 'deadlock' ? '手詰まり有り' : 'クリア保証'}</span>
              <span aria-hidden="true">·</span>
              <span>残り {remainingPairs} / {totalPairs}ペア</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-amber-200">{liveTileScore.toLocaleString()}点</span>
              {(settings.mistakeLimit !== null || mistakesCount > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={isAtMistakeLimit ? 'text-red-300 font-semibold' : 'text-emerald-100/80'}>
                    ミス {mistakesCount}
                    {settings.mistakeLimit !== null ? `/${settings.mistakeLimit}` : '回'}
                  </span>
                </>
              )}
              {combo >= 2 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300 font-semibold">{combo}連続</span>
                </>
              )}
            </>
          ) : (
            <span>本格二角取りパズル</span>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="p-2 rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label={muted ? '効果音をオンにする' : '効果音をミュート'}
            title={muted ? '効果音オン' : 'ミュート'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <button
              type="button"
              onClick={() => setPhase((prev) => (prev === 'PLAYING' ? 'PAUSED' : 'PLAYING'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
            >
              {phase === 'PAUSED' ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{phase === 'PAUSED' ? '再開' : '一時停止'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col">
        {phase === 'TITLE' && (
          <SetupScreen
            settings={settings}
            bestRecords={bestRecords}
            difficultyStats={difficultyStats}
            secretSources={secretSources}
            customTiles={customTiles}
            secretTargetCount={secretTargetCount}
            onChangeSecretTargetCount={setSecretTargetCount}
            onChangeSecretSources={setSecretSources}
            onChangeCustomTiles={setCustomTiles}
            onChangeSettings={setSettings}
            onOpenScoreboard={() => setScoreboardOpen(true)}
            onStart={() => startNewGame(settings)}
          />
        )}

        {(phase === 'PLAYING' || phase === 'PAUSED') && (
          <div className="flex-1 flex flex-col justify-center px-3 sm:px-6 py-3 sm:py-4 gap-3 max-w-[1260px] w-full mx-auto">
            {/* Active Game HUD Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#082118]/82 ring-1 ring-white/10">
              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  className={`inline-flex items-center gap-1.5 font-mono text-base sm:text-lg font-semibold tabular-nums ${
                    isTimeLow ? 'text-red-300' : 'text-[#F7F1E3]'
                  }`}
                >
                  <Clock className="w-4 h-4 opacity-80" />
                  <span>{timeLeft !== null ? formatTime(timeLeft) : formatTime(elapsedSec)}</span>
                  <span className="text-[11px] font-sans font-normal text-emerald-100/60">
                    {timeLeft !== null ? '残り' : '経過'}
                  </span>
                </div>

                {activeTimeLimitSec !== null && (
                  <div className="flex items-center gap-1 pl-2 border-l border-white/12">
                    <button
                      type="button"
                      onClick={() => handleAddTime(30)}
                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-medium text-emerald-50/90 whitespace-nowrap transition-colors"
                    >
                      +30秒
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddTime(60)}
                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-medium text-emerald-50/90 whitespace-nowrap transition-colors"
                    >
                      +60秒
                    </button>
                    <button
                      type="button"
                      onClick={handleSetUnlimitedTime}
                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-medium text-emerald-100/75 whitespace-nowrap transition-colors"
                    >
                      無制限
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={helpDisabled}
                  onClick={handleUseHelp}
                  className={`relative overflow-hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    helpDisabled
                      ? 'bg-white/[0.05] text-emerald-100/45 ring-1 ring-white/10 cursor-not-allowed'
                      : 'bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d]'
                  }`}
                >
                  {helpCooldownRemaining > 0 && (
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-amber-300/22 transition-[width] duration-100"
                      style={{ width: `${helpCooldownPct}%` }}
                      aria-hidden="true"
                    />
                  )}
                  <Lightbulb className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10 tabular-nums">
                    {settings.helpLimit === 0
                      ? 'ヘルプなし'
                      : helpCooldownRemaining > 0
                        ? `待機 ${helpCooldownCeil}秒`
                        : helpRemaining === null
                          ? 'ヘルプ'
                          : `ヘルプ (${helpRemaining})`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={history.length === 0}
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-35 text-xs font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>一手戻す</span>
                </button>

                <button
                  type="button"
                  onClick={() => startNewGame(settings)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>新局面</span>
                </button>

                <button
                  type="button"
                  onClick={() => finishGame('gave_up', elapsedSec, board, helpUsedCount, history)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-red-500/25 text-xs font-medium text-emerald-50/85 hover:text-red-100 whitespace-nowrap transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>終了・正解</span>
                </button>
              </div>
            </div>

            {/* Compact Per-Move Timer Strip */}
            {activeMoveTimeLimitSec !== null && moveTimeLeft !== null && (
              <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[#082118]/78 ring-1 ring-white/10">
                <span
                  className={`text-xs font-medium whitespace-nowrap tabular-nums ${
                    isMoveTimeLow ? 'text-red-300 font-semibold' : 'text-emerald-100/80'
                  }`}
                >
                  一手残り <span className="font-mono">{moveTimeLeft.toFixed(1)}秒</span>
                </span>
                <div className="flex-1 h-2 rounded-full bg-black/40 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-100 ${
                      isMoveTimeLow ? 'bg-red-400' : 'bg-[#e5b346]'
                    }`}
                    style={{ width: `${moveTimePct}%` }}
                  />
                </div>
                <span className="hidden sm:inline text-[11px] font-mono text-amber-200/80 whitespace-nowrap tabular-nums">
                  {activeMoveTimeLimitSec}秒制限 · 速攻 +{liveMoveBonus.toLocaleString()}
                </span>
              </div>
            )}

            {/* Compact Post-Mistake Lockout Bar */}
            {mistakeCooldownRemaining > 0 && (
              <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-red-950/55 ring-1 ring-red-400/35">
                <span className="text-xs font-semibold text-red-200 whitespace-nowrap tabular-nums">
                  誤答ロック 残り <span className="font-mono">{mistakeCooldownRemaining.toFixed(1)}秒</span>
                </span>
                <div className="flex-1 h-2 rounded-full bg-black/40 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-red-400 transition-[width] duration-100"
                    style={{ width: `${mistakeCooldownPct}%` }}
                  />
                </div>
                <span className="hidden sm:inline text-[11px] text-red-100/80 whitespace-nowrap">
                  選択を解除しました
                </span>
              </div>
            )}

            {/* Mobile compact progress line */}
            <div className="sm:hidden flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs text-emerald-100/75 tabular-nums">
              {activeCustomTiles && (
                <>
                  <span className="text-amber-300 font-semibold">裏</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{diff.label}</span>
              <span aria-hidden="true">·</span>
              <span>{activeLayoutLabel}</span>
              <span aria-hidden="true">·</span>
              <span>残{remainingPairs}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-amber-200">{liveTileScore.toLocaleString()}点</span>
              {(settings.mistakeLimit !== null || mistakesCount > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={isAtMistakeLimit ? 'text-red-300 font-semibold' : ''}>
                    ミス{mistakesCount}
                    {settings.mistakeLimit !== null ? `/${settings.mistakeLimit}` : ''}
                  </span>
                </>
              )}
            </div>

            {/* Board Area */}
            <div className="relative flex-1 flex items-center justify-center">
              <BoardView
                board={board}
                stackingMode={activeStackingMode}
                dimCoveredTilesUmazumi={settings.dimCoveredTilesUmazumi}
                customTiles={activeCustomTiles}
                highlightedTileId={highlightedTileId}
                selected={selected}
                hintPair={hintPair}
                activePath={activePath}
                activePathTone={hintPair && !activePath ? 'hint' : 'match'}
                mismatchPair={mismatchPair}
                interactive={phase === 'PLAYING' && !deadlockOpen && mistakeCooldownRemaining <= 0}
                onTileClick={handleTileClick}
              />

              {toast && (
                <div
                  role="status"
                  className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#092018]/95 ring-1 ring-amber-300/40 text-xs font-medium text-[#fff4d8] shadow-xl whitespace-nowrap"
                >
                  {toast}
                </div>
              )}

              {/* Pause Overlay */}
              {phase === 'PAUSED' && (
                <div className="absolute inset-0 z-30 rounded-xl bg-[#071c15]/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-5">
                  <h2
                    className="text-3xl font-bold tracking-widest text-[#F7F1E3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    一時停止中
                  </h2>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-emerald-100/75 tabular-nums">
                    <span>{diff.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeLayoutLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{settings.boardMode === 'deadlock' ? '手詰まり有り' : 'クリア保証'}</span>
                    <span aria-hidden="true">·</span>
                    <span>残り {remainingPairs}ペア</span>
                    <span aria-hidden="true">·</span>
                    <span>現在 {liveTileScore.toLocaleString()}点</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPhase('PLAYING')}
                      className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-sm font-bold transition-colors whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>再開する</span>
                    </button>
                    {activeTimeLimitSec !== null && (
                      <button
                        type="button"
                        onClick={() => handleAddTime(60)}
                        className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sm font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
                      >
                        +60秒延長
                      </button>
                    )}
                    {activeMoveTimeLimitSec !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMoveTimeLimitSec((prev) => (prev === null ? null : prev + 5));
                          showToast('一手の制限時間を +5秒 延長しました', 1600);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sm font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
                      >
                        一手 +5秒
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => finishGame('gave_up', elapsedSec, board, helpUsedCount, history)}
                      className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sm font-medium text-[#F4EFE4] whitespace-nowrap transition-colors"
                    >
                      終了して正解を見る
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedbackTimers();
                        setPhase('TITLE');
                      }}
                      className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-emerald-100/80 whitespace-nowrap transition-colors"
                    >
                      設定画面へ
                    </button>
                  </div>
                </div>
              )}

              {/* Deadlock Overlay */}
              {deadlockOpen && phase === 'PLAYING' && (
                <div className="absolute inset-0 z-30 rounded-xl bg-[#071c15]/88 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-4">
                  <h2
                    className="text-2xl sm:text-3xl font-bold text-[#F7F1E3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    手詰まりになりました
                  </h2>
                  <p className="text-xs sm:text-sm text-emerald-100/80 max-w-md leading-relaxed tabular-nums">
                    {history.length}ペア（{history.length * 2}枚）を取得して詰みに到達しました。
                    このまま結果へ進むと<strong>詰み到達の時間ボーナス・難易度ボーナス</strong>が加算され、
                    {settings.boardMode === 'deadlock'
                      ? '最大取得数と正解リプレイを確認できます。'
                      : '振り返りと正解手順を確認できます。'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => finishGame('deadlock', elapsedSec, board, helpUsedCount, history)}
                      className="px-5 py-2.5 rounded-xl bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-sm font-bold transition-colors whitespace-nowrap"
                    >
                      結果・最大ルートを見る
                    </button>
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={handleUndo}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-sm font-semibold text-[#F4EFE4] whitespace-nowrap transition-colors"
                      >
                        <Undo2 className="w-4 h-4" />
                        <span>一手戻す</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startNewGame(settings)}
                      className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-sm font-medium text-emerald-100/80 whitespace-nowrap transition-colors"
                    >
                      新しい局面
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Active Tile Strip (single horizontal row below the board; always ON in secret mode) */}
            {showStripInGame && (
              <ActiveTileStrip
                usedTileIds={usedTileIds}
                counts={tileCounts}
                customTiles={activeCustomTiles}
                highlightedTileId={highlightedTileId}
                sizePx={tileStripSizePx}
                onChangeSizePx={setTileStripSizePx}
                onToggleHighlight={handleToggleHighlight}
                onClearHighlight={() => setHighlightedTileId(null)}
                secretMode={Boolean(activeCustomTiles)}
              />
            )}
          </div>
        )}

        {phase === 'REVIEW' && (
          <ReviewScreen
            endReason={endReason}
            settings={settings}
            layoutLabel={activeLayoutLabel}
            stackingMode={activeStackingMode}
            dimCoveredTilesUmazumi={settings.dimCoveredTilesUmazumi}
            customTiles={activeCustomTiles}
            initialBoard={initialBoard}
            playerHistory={history}
            initialSolution={initialSolution}
            currentStateSolution={currentStateSolution}
            maxAchievablePairs={maxAchievablePairs}
            isFullClearable={isFullClearable}
            isExactMax={isExactMax}
            scoreBreakdown={scoreBreakdown}
            elapsedSec={elapsedSec}
            helpUsedCount={helpUsedCount}
            mistakesCount={mistakesCount}
            maxCombo={maxCombo}
            isNewHighScore={isNewHighScore}
            isNewBestTime={isNewBestTime}
            previousModeHighScore={previousModeHighScore}
            previousDifficultyHighScore={previousDifficultyHighScore}
            onOpenScoreboard={() => setScoreboardOpen(true)}
            onReplaySame={() => startNewGame(settings)}
            onBackToSetup={() => {
              clearFeedbackTimers();
              setPhase('TITLE');
            }}
          />
        )}
      </main>

      {scoreboardOpen && (
        <ScoreboardModal
          difficultyStats={difficultyStats}
          history={scoreHistory}
          onClearHistory={() => {
            clearScoreHistory();
            setScoreHistory([]);
          }}
          onClose={() => setScoreboardOpen(false)}
        />
      )}
    </div>
  );
}
