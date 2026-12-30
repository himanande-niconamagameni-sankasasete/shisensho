export type DifficultyId = 'easy' | 'normal' | 'hard' | 'master';
export type BoardMode = 'solvable' | 'deadlock';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  subtitle: string;
  rows: number;
  cols: number;
  tileTypes: number;
  defaultTimeSec: number | null;
  defaultHelpLimit: number | null;
  defaultHelpCooldownSec: number;
  /** Higher value mixes interior/outer placement more aggressively for trickier boards */
  shuffleBias: number;
  /** Base bonus points for difficulty */
  difficultyBonusBase: number;
  /** Score multiplier for time bonus */
  scoreMultiplier: number;
  /** Target par time in seconds for time bonus calculation */
  parTimeSec: number;
}

export const DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'easy',
    label: '初級',
    subtitle: '6×10 · 60枚',
    rows: 6,
    cols: 10,
    tileTypes: 15,
    defaultTimeSec: 300,
    defaultHelpLimit: null,
    defaultHelpCooldownSec: 3,
    shuffleBias: 0.25,
    difficultyBonusBase: 1000,
    scoreMultiplier: 1.0,
    parTimeSec: 210,
  },
  {
    id: 'normal',
    label: '中級',
    subtitle: '8×12 · 96枚',
    rows: 8,
    cols: 12,
    tileTypes: 24,
    defaultTimeSec: 420,
    defaultHelpLimit: 5,
    defaultHelpCooldownSec: 5,
    shuffleBias: 0.48,
    difficultyBonusBase: 2500,
    scoreMultiplier: 1.25,
    parTimeSec: 360,
  },
  {
    id: 'hard',
    label: '上級',
    subtitle: '8×14 · 112枚',
    rows: 8,
    cols: 14,
    tileTypes: 28,
    defaultTimeSec: 540,
    defaultHelpLimit: 3,
    defaultHelpCooldownSec: 10,
    shuffleBias: 0.68,
    difficultyBonusBase: 4500,
    scoreMultiplier: 1.5,
    parTimeSec: 480,
  },
  {
    id: 'master',
    label: '達人',
    subtitle: '8×17 · 136枚',
    rows: 8,
    cols: 17,
    tileTypes: 34,
    defaultTimeSec: 600,
    defaultHelpLimit: 3,
    defaultHelpCooldownSec: 15,
    shuffleBias: 0.85,
    difficultyBonusBase: 7000,
    scoreMultiplier: 2.0,
    parTimeSec: 660,
  },
];

export function getDifficultyConfig(id: DifficultyId): DifficultyConfig {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];
}

export interface GameSettings {
  difficulty: DifficultyId;
  boardMode: BoardMode;
  timeLimitSec: number | null; // null = unlimited
  moveTimeLimitSec: number | null; // null = unlimited per move (no move speed bonus)
  helpLimit: number | null; // null = unlimited, 0 = disabled
  helpCooldownSec: number; // seconds disabled after each use
  /** Whether mistake penalty increases with mistake count (100 * diffMult * count) */
  mistakeEscalation: boolean;
  /** Lockout duration in seconds after a wrong pair before another tile can be selected */
  mistakeCooldownSec: number;
  /** Maximum allowed mistakes; exceeding this triggers game over (null = unlimited) */
  mistakeLimit: number | null;
  /** Board arrangement shape: standard, clusters, pyramid, or combined clusters+pyramid */
  layoutType: 'standard' | 'clusters' | 'pyramid' | 'clusters_pyramid';
  clusterCount: 2 | 3 | 4;
  pyramidLayers: 2 | 3 | 4 | 5;
  /** Pyramid stacking style: imozumi (aligned columns) or umazumi (staggered half-offset) */
  pyramidStacking: 'imozumi' | 'umazumi';
  /** In umazumi mode, dim unpickable covered tiles instead of keeping standard brightness */
  dimCoveredTilesUmazumi: boolean;
  /** Secret mode: use auto-extracted custom tiles from user image/video */
  secretMode: boolean;
  /** Show active tile strip row below board during play */
  showTileStrip: boolean;
}

export interface Coord {
  r: number;
  c: number;
  z?: number;
}

export interface ConnectionPath {
  points: Coord[]; // 2, 3, or 4 vertices (may include virtual padding coords -1 / rows / cols)
  turns: 0 | 1 | 2;
  length: number;
}

export interface MoveOption {
  a: Coord;
  b: Coord;
  tileId: number;
  path: ConnectionPath;
}

export interface MoveRecord {
  step: number; // 1-indexed
  a: Coord;
  b: Coord;
  tileId: number;
  path: ConnectionPath;
  elapsedSec: number;
  usedHelp: boolean;
  /** Seconds spent deciding this move */
  moveDurationSec?: number;
  /** Speed bonus earned for this move (0 when move time limit is disabled) */
  moveBonus?: number;
}

export type GameBoard = (number | null)[][];

export type EndReason =
  | 'cleared'
  | 'timeout'
  | 'move_timeout'
  | 'mistake_limit'
  | 'deadlock'
  | 'gave_up';

export interface GeneratedGame {
  board: GameBoard;
  solution: MoveOption[];
  rows: number;
  cols: number;
  boardMode: BoardMode;
  maxAchievablePairs: number;
  /** True if solution clears the entire board */
  isFullClearable: boolean;
  /** True if search exhausted all states or found a full clear */
  isExactMax: boolean;
}

export interface ScoreBreakdown {
  tileScore: number;
  tilesTaken: number;
  pairsTaken: number;
  totalPairs: number;
  scoreMultiplier: number;
  difficultyBonus: number;
  modeBonusApplied: boolean;
  clearBonus: number;
  timeBonus: number;
  timeBonusLabel: string;
  moveTimeLimitSec: number | null;
  moveSpeedBonus: number;
  maxReachBonus: number;
  undoUsedCount: number;
  undoPenalty: number;
  helpUsedCount: number;
  helpPenalty: number;
  mistakeCount: number;
  mistakeEscalation: boolean;
  mistakePenalty: number;
  totalScore: number;
  parTimeSec: number;
}

export function cloneBoard(board: GameBoard): GameBoard {
  return board.map((row) => row.slice());
}

export function countRemainingTiles(board: GameBoard): number {
  let count = 0;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] !== null) count++;
    }
  }
  return count;
}

function isEmptyCell(board: GameBoard, rows: number, cols: number, r: number, c: number): boolean {
  if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
  return board[r][c] === null;
}

function isClearSegment(
  board: GameBoard,
  rows: number,
  cols: number,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): boolean {
  if (r1 === r2) {
    const start = Math.min(c1, c2) + 1;
    const end = Math.max(c1, c2);
    for (let c = start; c < end; c++) {
      if (!isEmptyCell(board, rows, cols, r1, c)) return false;
    }
    return true;
  }
  if (c1 === c2) {
    const start = Math.min(r1, r2) + 1;
    const end = Math.max(r1, r2);
    for (let r = start; r < end; r++) {
      if (!isEmptyCell(board, rows, cols, r, c1)) return false;
    }
    return true;
  }
  return false;
}

function manhattanPathLength(points: Coord[]): number {
  let len = 0;
  for (let i = 0; i < points.length - 1; i++) {
    len += Math.abs(points[i + 1].r - points[i].r) + Math.abs(points[i + 1].c - points[i].c);
  }
  return len;
}

/**
 * Finds the shortest legal Shisen-Sho path (0, 1, or 2 turns) between two cells.
 * When `ignoreTileMatch` is true, checks pathing between empty cells (used by generator).
 */
export function findConnectionPath(
  board: GameBoard,
  a: Coord,
  b: Coord,
  ignoreTileMatch = false,
): ConnectionPath | null {
  if (a.r === b.r && a.c === b.c) return null;
  const rows = board.length;
  const cols = board[0].length;

  if (!ignoreTileMatch) {
    const ta = board[a.r]?.[a.c];
    const tb = board[b.r]?.[b.c];
    if (ta === null || ta === undefined || tb === null || tb === undefined || ta !== tb) {
      return null;
    }
  }

  // 0 turns (straight line)
  if ((a.r === b.r || a.c === b.c) && isClearSegment(board, rows, cols, a.r, a.c, b.r, b.c)) {
    const points = [a, b];
    return { points, turns: 0, length: manhattanPathLength(points) };
  }

  // 1 turn (L shape)
  let best1: ConnectionPath | null = null;
  const c1: Coord = { r: a.r, c: b.c };
  if (
    isEmptyCell(board, rows, cols, c1.r, c1.c) &&
    isClearSegment(board, rows, cols, a.r, a.c, c1.r, c1.c) &&
    isClearSegment(board, rows, cols, c1.r, c1.c, b.r, b.c)
  ) {
    const pts = [a, c1, b];
    best1 = { points: pts, turns: 1, length: manhattanPathLength(pts) };
  }
  const c2: Coord = { r: b.r, c: a.c };
  if (
    isEmptyCell(board, rows, cols, c2.r, c2.c) &&
    isClearSegment(board, rows, cols, a.r, a.c, c2.r, c2.c) &&
    isClearSegment(board, rows, cols, c2.r, c2.c, b.r, b.c)
  ) {
    const pts = [a, c2, b];
    const candidate: ConnectionPath = { points: pts, turns: 1, length: manhattanPathLength(pts) };
    if (!best1 || candidate.length < best1.length) {
      best1 = candidate;
    }
  }
  if (best1) return best1;

  // 2 turns (U or Z shape via padding ring -1..rows, -1..cols)
  let best2: ConnectionPath | null = null;

  for (let c = -1; c <= cols; c++) {
    if (c === a.c || c === b.c) continue;
    if (
      isEmptyCell(board, rows, cols, a.r, c) &&
      isEmptyCell(board, rows, cols, b.r, c) &&
      isClearSegment(board, rows, cols, a.r, a.c, a.r, c) &&
      isClearSegment(board, rows, cols, a.r, c, b.r, c) &&
      isClearSegment(board, rows, cols, b.r, c, b.r, b.c)
    ) {
      const pts = [a, { r: a.r, c }, { r: b.r, c }, b];
      const len = manhattanPathLength(pts);
      if (!best2 || len < best2.length) {
        best2 = { points: pts, turns: 2, length: len };
      }
    }
  }

  for (let r = -1; r <= rows; r++) {
    if (r === a.r || r === b.r) continue;
    if (
      isEmptyCell(board, rows, cols, r, a.c) &&
      isEmptyCell(board, rows, cols, r, b.c) &&
      isClearSegment(board, rows, cols, a.r, a.c, r, a.c) &&
      isClearSegment(board, rows, cols, r, a.c, r, b.c) &&
      isClearSegment(board, rows, cols, r, b.c, b.r, b.c)
    ) {
      const pts = [a, { r, c: a.c }, { r, c: b.c }, b];
      const len = manhattanPathLength(pts);
      if (!best2 || len < best2.length) {
        best2 = { points: pts, turns: 2, length: len };
      }
    }
  }

  return best2;
}

export function findAllValidMoves(board: GameBoard): MoveOption[] {
  const byTile = new Map<number, Coord[]>();
  const rows = board.length;
  const cols = board[0].length;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = board[r][c];
      if (id === null) continue;
      let list = byTile.get(id);
      if (!list) {
        list = [];
        byTile.set(id, list);
      }
      list.push({ r, c });
    }
  }

  const moves: MoveOption[] = [];
  byTile.forEach((coords, tileId) => {
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const path = findConnectionPath(board, coords[i], coords[j]);
        if (path) {
          moves.push({ a: coords[i], b: coords[j], tileId, path });
        }
      }
    }
  });

  return moves;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildPairTileIds(totalCells: number, tileTypes: number): number[] {
  const allTypes = shuffle(Array.from({ length: 34 }, (_, i) => i));
  const chosenTypes = allTypes.slice(0, tileTypes);
  const pairs: number[] = [];
  const copiesPerType = totalCells / tileTypes; // Always 4 for standard configs
  const pairsPerType = Math.floor(copiesPerType / 2);

  for (const t of chosenTypes) {
    for (let k = 0; k < pairsPerType; k++) {
      pairs.push(t);
    }
  }
  // Safety fill if odd divisibility ever occurred
  let idx = 0;
  while (pairs.length < totalCells / 2) {
    pairs.push(chosenTypes[idx % chosenTypes.length]);
    idx++;
  }
  return shuffle(pairs);
}

function verifySolution(initialBoard: GameBoard, solution: MoveOption[]): boolean {
  const b = cloneBoard(initialBoard);
  for (const move of solution) {
    const path = findConnectionPath(b, move.a, move.b);
    if (!path) return false;
    b[move.a.r][move.a.c] = null;
    b[move.b.r][move.b.c] = null;
  }
  return countRemainingTiles(b) === 0;
}

function attemptReverseGenerate(
  rows: number,
  cols: number,
  tileTypes: number,
  shuffleBias: number,
): GeneratedGame | null {
  const totalCells = rows * cols;
  const board: GameBoard = Array.from({ length: rows }, () => Array(cols).fill(null));
  const pairIds = buildPairTileIds(totalCells, tileTypes);
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;
  const maxDist = Math.hypot(centerR, centerC) || 1;

  const placedReverse: { a: Coord; b: Coord; tileId: number }[] = [];

  for (let p = 0; p < pairIds.length; p++) {
    const tileId = pairIds[p];
    const empties: { r: number; c: number; weight: number }[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (board[r][c] === null) {
          // Cells near the center get placed earlier (removed later in real play)
          const distNorm = Math.hypot(r - centerR, c - centerC) / maxDist;
          const randomJitter = Math.random() * shuffleBias * 1.15;
          empties.push({ r, c, weight: distNorm + randomJitter });
        }
      }
    }

    if (empties.length < 2) return null;
    empties.sort((x, y) => x.weight - y.weight);

    const candidateLimit = Math.min(empties.length, 22);
    let placed = false;

    for (let i = 0; i < candidateLimit && !placed; i++) {
      const a = empties[i];
      // Try partners that are connectable and reasonably distributed
      const partnerIndices: number[] = [];
      for (let j = i + 1; j < empties.length; j++) {
        partnerIndices.push(j);
      }
      const partnerOrder =
        shuffleBias > 0.4 ? shuffle(partnerIndices.slice(0, 32)).concat(partnerIndices.slice(32)) : partnerIndices;

      for (let k = 0; k < partnerOrder.length; k++) {
        const b = empties[partnerOrder[k]];
        // Keep path check strictly through empty cells
        if (findConnectionPath(board, a, b, true)) {
          board[a.r][a.c] = tileId;
          board[b.r][b.c] = tileId;
          placedReverse.push({ a: { r: a.r, c: a.c }, b: { r: b.r, c: b.c }, tileId });
          placed = true;
          break;
        }
      }
    }

    if (!placed) return null;
  }

  // Build exact forward solution with recomputed paths on the forward board states
  const sim = cloneBoard(board);
  const solution: MoveOption[] = [];
  for (let i = placedReverse.length - 1; i >= 0; i--) {
    const step = placedReverse[i];
    const path = findConnectionPath(sim, step.a, step.b);
    if (!path) return null;
    solution.push({ a: step.a, b: step.b, tileId: step.tileId, path });
    sim[step.a.r][step.a.c] = null;
    sim[step.b.r][step.b.c] = null;
  }

  if (countRemainingTiles(sim) !== 0) return null;
  if (!verifySolution(board, solution)) return null;

  return {
    board,
    solution,
    rows,
    cols,
    boardMode: 'solvable',
    maxAchievablePairs: solution.length,
    isFullClearable: true,
    isExactMax: true,
  };
}

/**
 * Generates a guaranteed solvable Shisen-Sho board with its exact full solution path.
 */
export function generateSolvableBoard(difficultyId: DifficultyId): GeneratedGame {
  const cfg = getDifficultyConfig(difficultyId);
  const { rows, cols, tileTypes, shuffleBias } = cfg;

  // Gradually reduce shuffleBias if an attempt struggles, guaranteeing fast completion
  for (let attempt = 0; attempt < 50; attempt++) {
    const bias = Math.max(0.0, shuffleBias * (1 - Math.floor(attempt / 10) * 0.25));
    const result = attemptReverseGenerate(rows, cols, tileTypes, bias);
    if (result) {
      return result;
    }
  }

  // Deterministic interior-outward fallback (mathematically always fills cleanly)
  const board: GameBoard = Array.from({ length: rows }, () => Array(cols).fill(null));
  const pairIds = buildPairTileIds(rows * cols, tileTypes);
  const reverse: { a: Coord; b: Coord; tileId: number }[] = [];
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;

  const allCoords: Coord[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      allCoords.push({ r, c });
    }
  }
  allCoords.sort((a, b) => Math.hypot(a.r - centerR, a.c - centerC) - Math.hypot(b.r - centerR, b.c - centerC));

  for (let p = 0; p < pairIds.length; p++) {
    const a = allCoords[p * 2];
    const b = allCoords[p * 2 + 1];
    board[a.r][a.c] = pairIds[p];
    board[b.r][b.c] = pairIds[p];
    reverse.push({ a, b, tileId: pairIds[p] });
  }

  const sim = cloneBoard(board);
  const solution: MoveOption[] = [];
  for (let i = reverse.length - 1; i >= 0; i--) {
    const s = reverse[i];
    const path = findConnectionPath(sim, s.a, s.b);
    if (!path) {
      // Fallback: find any valid pair in case deterministic order missed an edge
      const moves = findAllValidMoves(sim);
      if (moves.length === 0) break;
      const pick = moves[0];
      solution.push(pick);
      sim[pick.a.r][pick.a.c] = null;
      sim[pick.b.r][pick.b.c] = null;
    } else {
      solution.push({ a: s.a, b: s.b, tileId: s.tileId, path });
      sim[s.a.r][s.a.c] = null;
      sim[s.b.r][s.b.c] = null;
    }
  }

  return {
    board,
    solution,
    rows,
    cols,
    boardMode: 'solvable',
    maxAchievablePairs: solution.length,
    isFullClearable: countRemainingTiles(sim) === 0,
    isExactMax: countRemainingTiles(sim) === 0,
  };
}

function buildRandomShuffledBoard(rows: number, cols: number, tileTypes: number): GameBoard {
  const totalCells = rows * cols;
  const pairIds = buildPairTileIds(totalCells, tileTypes);
  const allTiles = shuffle(pairIds.flatMap((id) => [id, id]));
  const board: GameBoard = [];
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    const row: (number | null)[] = [];
    for (let c = 0; c < cols; c++) {
      row.push(allTiles[idx++]);
    }
    board.push(row);
  }
  return board;
}

/**
 * Finds the longest valid move sequence (maximizing tiles removed) from a board state.
 * Combines diversified greedy rollouts with a bounded DFS so both solvable and
 * deadlock-possible boards return a strong replayable sequence quickly.
 */
export function findBestSolutionFromState(
  initialBoard: GameBoard,
  maxNodes = 4500,
  rollouts = 24,
): { bestMoves: MoveOption[]; isFullClear: boolean; exhausted: boolean } {
  const targetPairs = countRemainingTiles(initialBoard) / 2;
  if (targetPairs === 0) {
    return { bestMoves: [], isFullClear: true, exhausted: true };
  }

  let bestMoves: MoveOption[] = [];

  const countByTile = (b: GameBoard): Map<number, number> => {
    const counts = new Map<number, number>();
    for (let r = 0; r < b.length; r++) {
      for (let c = 0; c < b[r].length; c++) {
        const v = b[r][c];
        if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }
    return counts;
  };

  // Phase 1: Fast diversified heuristic rollouts
  for (let run = 0; run < rollouts; run++) {
    const b = cloneBoard(initialBoard);
    const seq: MoveOption[] = [];

    while (seq.length < targetPairs) {
      const moves = findAllValidMoves(b);
      if (moves.length === 0) break;

      const counts = countByTile(b);
      // Score each move; add slight randomness after the first pure-greedy rollout
      const scored = moves.map((m) => {
        const c = counts.get(m.tileId) ?? 0;
        const jitter = run === 0 ? 0 : Math.random() * 6.5;
        const score = (c === 2 ? -8 : 0) + m.path.turns * 1.6 + m.path.length * 0.08 + jitter;
        return { m, score };
      });
      scored.sort((x, y) => x.score - y.score);
      const pick = scored[0].m;
      seq.push(pick);
      b[pick.a.r][pick.a.c] = null;
      b[pick.b.r][pick.b.c] = null;
    }

    if (seq.length > bestMoves.length) {
      bestMoves = seq;
      if (bestMoves.length === targetPairs) {
        return { bestMoves, isFullClear: true, exhausted: true };
      }
    }
  }

  // Phase 2: Bounded DFS to push the best sequence even further (or prove exact max / full clear)
  const board = cloneBoard(initialBoard);
  const pathStack: MoveOption[] = [];
  const visited = new Set<string>();
  let nodes = 0;
  let foundFull = false;

  const hashBoard = (): string => {
    let s = '';
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        const v = board[r][c];
        s += v === null ? '.' : String.fromCharCode(48 + v);
      }
    }
    return s;
  };

  function dfs(remainingPairs: number): boolean {
    if (remainingPairs === 0) {
      bestMoves = pathStack.slice();
      foundFull = true;
      return true;
    }
    if (++nodes > maxNodes) return false;

    const moves = findAllValidMoves(board);
    if (moves.length === 0) {
      if (pathStack.length > bestMoves.length) {
        bestMoves = pathStack.slice();
      }
      return false;
    }

    const key = hashBoard();
    if (visited.has(key)) return false;
    visited.add(key);

    const counts = countByTile(board);
    moves.sort((m1, m2) => {
      const c1 = counts.get(m1.tileId) ?? 0;
      const c2 = counts.get(m2.tileId) ?? 0;
      const s1 = (c1 === 2 ? -10 : 0) + m1.path.turns * 1.8 + m1.path.length * 0.09;
      const s2 = (c2 === 2 ? -10 : 0) + m2.path.turns * 1.8 + m2.path.length * 0.09;
      return s1 - s2;
    });

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      board[m.a.r][m.a.c] = null;
      board[m.b.r][m.b.c] = null;
      pathStack.push(m);
      if (pathStack.length > bestMoves.length) {
        bestMoves = pathStack.slice();
      }
      if (dfs(remainingPairs - 1)) {
        return true;
      }
      pathStack.pop();
      board[m.a.r][m.a.c] = m.tileId;
      board[m.b.r][m.b.c] = m.tileId;
      if (nodes > maxNodes) return false;
    }

    return false;
  }

  dfs(targetPairs);

  return {
    bestMoves,
    isFullClear: foundFull || bestMoves.length === targetPairs,
    exhausted: foundFull || nodes <= maxNodes,
  };
}

/**
 * Generates a randomly shuffled board where deadlocks are possible,
 * and computes the longest (max-tile) solution sequence found for replay & scoring.
 */
export function generateDeadlockBoard(difficultyId: DifficultyId): GeneratedGame {
  const cfg = getDifficultyConfig(difficultyId);
  const { rows, cols, tileTypes } = cfg;

  let board = buildRandomShuffledBoard(rows, cols, tileTypes);
  // Ensure at least 3 opening moves so the game is fun from turn 1
  for (let attempt = 0; attempt < 12; attempt++) {
    if (findAllValidMoves(board).length >= 3) break;
    board = buildRandomShuffledBoard(rows, cols, tileTypes);
  }

  const maxNodes = rows * cols >= 120 ? 3500 : 4500;
  const rollouts = rows * cols >= 120 ? 22 : 30;
  const solved = findBestSolutionFromState(board, maxNodes, rollouts);

  return {
    board,
    solution: solved.bestMoves,
    rows,
    cols,
    boardMode: 'deadlock',
    maxAchievablePairs: solved.bestMoves.length,
    isFullClearable: solved.isFullClear,
    isExactMax: solved.exhausted,
  };
}

/**
 * Unified board generator supporting both guaranteed-solvable and deadlock-possible modes.
 */
export function generateBoard(difficultyId: DifficultyId, boardMode: BoardMode): GeneratedGame {
  if (boardMode === 'deadlock') {
    return generateDeadlockBoard(difficultyId);
  }
  return generateSolvableBoard(difficultyId);
}

/**
 * Calculates speed bonus for a single move when a per-move time limit is active.
 * Returns 0 when `moveTimeLimitSec` is null (unlimited per move).
 */
export function calculateMoveSpeedBonus(
  moveDurationSec: number,
  moveTimeLimitSec: number | null,
  scoreMultiplier: number,
): number {
  if (moveTimeLimitSec === null || moveTimeLimitSec <= 0) return 0;
  const remainingRatio = Math.max(0, Math.min(1, (moveTimeLimitSec - moveDurationSec) / moveTimeLimitSec));
  return Math.round(remainingRatio * 150 * scoreMultiplier);
}

/**
 * Penalty for the k-th mistake (1-indexed).
 * Base -100 × difficulty multiplier, multiplied by k when escalation is enabled.
 */
export function calculateSingleMistakePenalty(
  mistakeNumber: number,
  scoreMultiplier: number,
  escalating: boolean,
): number {
  const factor = escalating ? Math.max(1, mistakeNumber) : 1;
  return Math.round(100 * scoreMultiplier * factor);
}

/**
 * Total cumulative penalty for `mistakeCount` mistakes.
 */
export function calculateTotalMistakePenalty(
  mistakeCount: number,
  scoreMultiplier: number,
  escalating: boolean,
): number {
  let sum = 0;
  for (let k = 1; k <= mistakeCount; k++) {
    sum += calculateSingleMistakePenalty(k, scoreMultiplier, escalating);
  }
  return sum;
}

/**
 * Calculates the full score breakdown for a completed or ended Shisen-Sho game.
 * - Tile score: 100 pts per tile removed (200 pts per pair)
 * - Difficulty bonus: scaled by difficulty, progress, and ×1.2 in deadlock-possible mode
 * - Full clear bonus: awarded when all tiles are cleared
 * - Time bonus: awarded on full clear OR reaching deadlock based on elapsed speed vs target pace
 * - Move speed bonus: awarded per move ONLY when a per-move time limit is enabled (faster = higher)
 * - Max-reach bonus: awarded in deadlock mode when matching/exceeding reference max pairs
 * - Penalties: Undo (-200 × diffMult), Help (-500 × diffMult), Mistake (-100 × diffMult [× count if escalating])
 */
export function calculateScore(params: {
  difficulty: DifficultyId;
  boardMode: BoardMode;
  endReason: EndReason;
  pairsTaken: number;
  totalPairs: number;
  elapsedSec: number;
  maxAchievablePairs: number;
  undoUsedCount?: number;
  helpUsedCount?: number;
  mistakeCount?: number;
  mistakeEscalation?: boolean;
  moveTimeLimitSec?: number | null;
  moveSpeedBonus?: number;
}): ScoreBreakdown {
  const {
    difficulty,
    boardMode,
    endReason,
    pairsTaken,
    totalPairs,
    elapsedSec,
    maxAchievablePairs,
    undoUsedCount = 0,
    helpUsedCount = 0,
    mistakeCount = 0,
    mistakeEscalation = true,
    moveTimeLimitSec = null,
    moveSpeedBonus = 0,
  } = params;
  const diff = getDifficultyConfig(difficulty);
  const tilesTaken = pairsTaken * 2;
  const progressRatio = totalPairs > 0 ? Math.min(1, pairsTaken / totalPairs) : 0;

  // 1. Base score for tiles removed
  const tileScore = tilesTaken * 100;

  // 2. Difficulty bonus (deadlock-possible mode carries a 1.2x risk bonus)
  const modeMult = boardMode === 'deadlock' ? 1.2 : 1.0;
  const difficultyBonus = Math.round(diff.difficultyBonusBase * progressRatio * modeMult);

  // 3. Full clear bonus
  const clearBonus = endReason === 'cleared' ? Math.round(diff.difficultyBonusBase * 0.8 * modeMult) : 0;

  // 4. Time bonus (on full clear OR deadlock!)
  let timeBonus = 0;
  let timeBonusLabel = '時間ボーナス（途中終了のためなし）';
  if (endReason === 'cleared') {
    const savedSec = Math.max(0, diff.parTimeSec - elapsedSec);
    timeBonus = Math.round((savedSec * 10 + 250) * diff.scoreMultiplier);
    timeBonusLabel =
      savedSec > 0
        ? `時間ボーナス（全取り · 目標より${formatTime(savedSec)}速い）`
        : '時間ボーナス（全取り達成）';
  } else if (endReason === 'deadlock') {
    const expectedSec = diff.parTimeSec * progressRatio;
    const savedSec = Math.max(0, expectedSec - elapsedSec);
    timeBonus = Math.round((savedSec * 6 + progressRatio * 350) * diff.scoreMultiplier);
    timeBonusLabel =
      savedSec > 0
        ? `時間ボーナス（詰み到達 · 目標ペースより${formatTime(savedSec)}速い）`
        : '時間ボーナス（詰み到達）';
  }

  // 5. Max-reach bonus in deadlock-possible mode when reaching/exceeding reference max
  const maxReachBonus =
    boardMode === 'deadlock' &&
    pairsTaken > 0 &&
    pairsTaken >= maxAchievablePairs &&
    (endReason === 'deadlock' || endReason === 'cleared')
      ? Math.round(1000 * diff.scoreMultiplier)
      : 0;

  // 6. Per-move speed bonus (strictly 0 when move time limit is disabled)
  const effectiveMoveSpeedBonus = moveTimeLimitSec === null ? 0 : Math.max(0, Math.round(moveSpeedBonus));

  // 7. Penalties: Undo, Help, and Mistake
  const undoPenalty = Math.round(undoUsedCount * 200 * diff.scoreMultiplier);
  const helpPenalty = Math.round(helpUsedCount * 500 * diff.scoreMultiplier);
  const mistakePenalty = calculateTotalMistakePenalty(
    mistakeCount,
    diff.scoreMultiplier,
    mistakeEscalation,
  );

  const totalScore = Math.max(
    0,
    tileScore +
      difficultyBonus +
      clearBonus +
      timeBonus +
      effectiveMoveSpeedBonus +
      maxReachBonus -
      undoPenalty -
      helpPenalty -
      mistakePenalty,
  );

  return {
    tileScore,
    tilesTaken,
    pairsTaken,
    totalPairs,
    scoreMultiplier: diff.scoreMultiplier,
    difficultyBonus,
    modeBonusApplied: boardMode === 'deadlock',
    clearBonus,
    timeBonus,
    timeBonusLabel,
    moveTimeLimitSec,
    moveSpeedBonus: effectiveMoveSpeedBonus,
    maxReachBonus,
    undoUsedCount,
    undoPenalty,
    helpUsedCount,
    helpPenalty,
    mistakeCount,
    mistakeEscalation,
    mistakePenalty,
    totalScore,
    parTimeSec: diff.parTimeSec,
  };
}

/**
 * Attempts to solve the remaining board from an arbitrary state using a bounded DFS.
 * Returns a sequence of moves that clears the board, or null if timed out / unsolvable.
 */
export function solveBoardFromState(
  initialBoard: GameBoard,
  maxNodes = 4000,
): { solution: MoveOption[] | null; exhausted: boolean } {
  const board = cloneBoard(initialBoard);
  const targetPairs = countRemainingTiles(board) / 2;
  if (targetPairs === 0) return { solution: [], exhausted: true };

  let nodes = 0;
  const pathStack: MoveOption[] = [];
  const visited = new Set<string>();

  const hashBoard = (): string => {
    let s = '';
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        const v = board[r][c];
        s += v === null ? '.' : String.fromCharCode(48 + v);
      }
    }
    return s;
  };

  function dfs(remainingPairs: number): boolean {
    if (remainingPairs === 0) return true;
    if (++nodes > maxNodes) return false;

    const moves = findAllValidMoves(board);
    if (moves.length === 0) return false;

    const key = hashBoard();
    if (visited.has(key)) return false;
    visited.add(key);

    // Heuristic: prefer clearing pairs of tiles that have all 4 remaining or shorter paths
    const counts = new Map<number, number>();
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        const v = board[r][c];
        if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }

    moves.sort((m1, m2) => {
      const c1 = counts.get(m1.tileId) ?? 0;
      const c2 = counts.get(m2.tileId) ?? 0;
      // Clearing a final pair of a tile (count === 2) reduces branching cleanly!
      const score1 = (c1 === 2 ? -10 : 0) + m1.path.turns * 2 + m1.path.length * 0.1;
      const score2 = (c2 === 2 ? -10 : 0) + m2.path.turns * 2 + m2.path.length * 0.1;
      return score1 - score2;
    });

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      board[m.a.r][m.a.c] = null;
      board[m.b.r][m.b.c] = null;
      pathStack.push(m);
      if (dfs(remainingPairs - 1)) {
        return true;
      }
      pathStack.pop();
      board[m.a.r][m.a.c] = m.tileId;
      board[m.b.r][m.b.c] = m.tileId;
      if (nodes > maxNodes) return false;
    }

    return false;
  }

  const found = dfs(targetPairs);
  return {
    solution: found ? pathStack.slice() : null,
    exhausted: nodes <= maxNodes,
  };
}

/**
 * Reconstructs the exact board state after applying the first `count` moves.
 */
export function replayBoardToStep(
  initialBoard: GameBoard,
  moves: Pick<MoveOption, 'a' | 'b'>[],
  count: number,
): GameBoard {
  const b = cloneBoard(initialBoard);
  const limit = Math.min(Math.max(0, count), moves.length);
  for (let i = 0; i < limit; i++) {
    b[moves[i].a.r][moves[i].a.c] = null;
    b[moves[i].b.r][moves[i].b.c] = null;
  }
  return b;
}

export function formatTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatTurnLabel(turns: 0 | 1 | 2): string {
  if (turns === 0) return '直線';
  if (turns === 1) return '1回折';
  return '2回折';
}

export function formatCoord(coord: Coord): string {
  return `R${coord.r + 1}C${coord.c + 1}`;
}
