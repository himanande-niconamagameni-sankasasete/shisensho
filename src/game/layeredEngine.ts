import {
  BoardMode,
  ConnectionPath,
  Coord,
  DifficultyId,
  MoveOption,
  getDifficultyConfig,
} from './engine';
import {
  CellPos,
  LayoutConfig,
  LayoutMask,
  PyramidStackingMode,
  buildLayoutMask,
  getLayerShift,
  getTileCenter,
} from './layouts';

/** 3D board indexed as board[z][r][c] (tileId or null) */
export type LayeredBoard = (number | null)[][][];

export interface GeneratedLayeredGame {
  board: LayeredBoard;
  solution: MoveOption[];
  layers: number;
  rows: number;
  cols: number;
  totalCells: number;
  usedTileIds: number[];
  boardMode: BoardMode;
  layoutLabel: string;
  stackingMode: PyramidStackingMode;
  maxAchievablePairs: number;
  isFullClearable: boolean;
  isExactMax: boolean;
}

export function cloneLayeredBoard(board: LayeredBoard): LayeredBoard {
  return board.map((layer) => layer.map((row) => row.slice()));
}

export function sameCoord3D(a: Coord | null | undefined, b: Coord | null | undefined): boolean {
  if (!a || !b) return false;
  return (a.z ?? 0) === (b.z ?? 0) && a.r === b.r && a.c === b.c;
}

export function countRemainingTiles3D(board: LayeredBoard): number {
  let count = 0;
  for (let z = 0; z < board.length; z++) {
    for (let r = 0; r < board[z].length; r++) {
      for (let c = 0; c < board[z][r].length; c++) {
        if (board[z][r][c] !== null) count++;
      }
    }
  }
  return count;
}

export function getTileCounts3D(board: LayeredBoard): Map<number, number> {
  const counts = new Map<number, number>();
  for (let z = 0; z < board.length; z++) {
    for (let r = 0; r < board[z].length; r++) {
      for (let c = 0; c < board[z][r].length; c++) {
        const id = board[z][r][c];
        if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * Returns true if any non-null tile at layer >= `minZ` overlaps the continuous
 * 1×1 footprint centered at `(centerR, centerC)`.
 */
function hasOverlapFromLayer(
  board: LayeredBoard,
  centerR: number,
  centerC: number,
  minZ: number,
  stackingMode: PyramidStackingMode,
): boolean {
  const rows = board[0]?.length ?? 0;
  const cols = board[0]?.[0]?.length ?? 0;

  for (let z = minZ; z < board.length; z++) {
    const shift = getLayerShift(z, stackingMode);
    if (shift === 0) {
      const rExact = centerR - 0.5;
      const cExact = centerC - 0.5;
      const rMin = Math.max(0, Math.floor(rExact - 0.98 + 1e-6));
      const rMax = Math.min(rows - 1, Math.ceil(rExact + 0.98 - 1e-6));
      const cMin = Math.max(0, Math.floor(cExact - 0.98 + 1e-6));
      const cMax = Math.min(cols - 1, Math.ceil(cExact + 0.98 - 1e-6));
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (board[z][r][c] !== null && Math.abs(r + 0.5 - centerR) < 0.99 && Math.abs(c + 0.5 - centerC) < 0.99) {
            return true;
          }
        }
      }
    } else {
      const rMin = Math.max(0, Math.floor(centerR - 0.5 - shift - 0.98 + 1e-6));
      const rMax = Math.min(rows - 1, Math.ceil(centerR - 0.5 - shift + 0.98 - 1e-6));
      const cMin = Math.max(0, Math.floor(centerC - 0.5 - shift - 0.98 + 1e-6));
      const cMax = Math.min(cols - 1, Math.ceil(centerC - 0.5 - shift + 0.98 - 1e-6));
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (
            board[z][r][c] !== null &&
            Math.abs(r + 0.5 + shift - centerR) < 0.99 &&
            Math.abs(c + 0.5 + shift - centerC) < 0.99
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

export function isCellExposed(
  board: LayeredBoard,
  coord: Coord,
  stackingMode: PyramidStackingMode = 'imozumi',
): boolean {
  const z = coord.z ?? 0;
  const val = board[z]?.[coord.r]?.[coord.c];
  if (val === null || val === undefined) return false;
  if (z >= board.length - 1) return true;
  if (stackingMode === 'imozumi') {
    for (let uz = z + 1; uz < board.length; uz++) {
      if (board[uz]?.[coord.r]?.[coord.c] !== null) return false;
    }
    return true;
  }
  const center = getTileCenter(z, coord.r, coord.c, stackingMode);
  return !hasOverlapFromLayer(board, center.r, center.c, z + 1, stackingMode);
}

/**
 * A virtual cell (r, c) on plane `planeZ` is clear if no tile sits at layer >= planeZ overlapping it.
 * Outer padding lane (-1 / rows / cols) is always clear.
 */
function isClearAtHeight(
  board: LayeredBoard,
  rows: number,
  cols: number,
  r: number,
  c: number,
  planeZ: number,
  stackingMode: PyramidStackingMode,
): boolean {
  if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
  if (stackingMode === 'imozumi') {
    for (let z = planeZ; z < board.length; z++) {
      if (board[z]?.[r]?.[c] !== null) return false;
    }
    return true;
  }
  const center = getTileCenter(planeZ, r, c, stackingMode);
  return !hasOverlapFromLayer(board, center.r, center.c, planeZ, stackingMode);
}

function isClearSegment3D(
  board: LayeredBoard,
  rows: number,
  cols: number,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  planeZ: number,
  stackingMode: PyramidStackingMode,
): boolean {
  if (r1 === r2) {
    const start = Math.min(c1, c2) + 1;
    const end = Math.max(c1, c2);
    for (let c = start; c < end; c++) {
      if (!isClearAtHeight(board, rows, cols, r1, c, planeZ, stackingMode)) return false;
    }
    return true;
  }
  if (c1 === c2) {
    const start = Math.min(r1, r2) + 1;
    const end = Math.max(r1, r2);
    for (let r = start; r < end; r++) {
      if (!isClearAtHeight(board, rows, cols, r, c1, planeZ, stackingMode)) return false;
    }
    return true;
  }
  return false;
}

function manhattanLength(points: Coord[]): number {
  let len = 0;
  for (let i = 0; i < points.length - 1; i++) {
    len += Math.abs(points[i + 1].r - points[i].r) + Math.abs(points[i + 1].c - points[i].c);
  }
  return len;
}

/**
 * Finds the shortest legal 0/1/2-turn orthogonal path between two exposed tiles on a layered board.
 * Endpoints retain their `z` coordinates so the SVG path aligns accurately with 3D stacked layers.
 */
export function findConnectionPath3D(
  board: LayeredBoard,
  a: Coord,
  b: Coord,
  ignoreTileMatch = false,
  planeOverride?: number,
  stackingMode: PyramidStackingMode = 'imozumi',
): ConnectionPath | null {
  const za = a.z ?? 0;
  const zb = b.z ?? 0;
  if (za === zb && a.r === b.r && a.c === b.c) return null;

  const rows = board[0]?.length ?? 0;
  const cols = board[0]?.[0]?.length ?? 0;
  const planeZ = planeOverride ?? Math.max(za, zb);

  if (!ignoreTileMatch) {
    if (!isCellExposed(board, a, stackingMode) || !isCellExposed(board, b, stackingMode)) return null;
    const ta = board[za]?.[a.r]?.[a.c];
    const tb = board[zb]?.[b.r]?.[b.c];
    if (ta === null || ta === undefined || tb === null || tb === undefined || ta !== tb) {
      return null;
    }
  }

  const startPt: Coord = { z: za, r: a.r, c: a.c };
  const endPt: Coord = { z: zb, r: b.r, c: b.c };

  // 0 turns
  if (
    (a.r === b.r || a.c === b.c) &&
    isClearSegment3D(board, rows, cols, a.r, a.c, b.r, b.c, planeZ, stackingMode)
  ) {
    const pts = [startPt, endPt];
    return { points: pts, turns: 0, length: manhattanLength(pts) };
  }

  // 1 turn
  let best1: ConnectionPath | null = null;
  const c1: Coord = { z: planeZ, r: a.r, c: b.c };
  if (
    isClearAtHeight(board, rows, cols, c1.r, c1.c, planeZ, stackingMode) &&
    isClearSegment3D(board, rows, cols, a.r, a.c, c1.r, c1.c, planeZ, stackingMode) &&
    isClearSegment3D(board, rows, cols, c1.r, c1.c, b.r, b.c, planeZ, stackingMode)
  ) {
    const pts = [startPt, c1, endPt];
    best1 = { points: pts, turns: 1, length: manhattanLength(pts) };
  }
  const c2: Coord = { z: planeZ, r: b.r, c: a.c };
  if (
    isClearAtHeight(board, rows, cols, c2.r, c2.c, planeZ, stackingMode) &&
    isClearSegment3D(board, rows, cols, a.r, a.c, c2.r, c2.c, planeZ, stackingMode) &&
    isClearSegment3D(board, rows, cols, c2.r, c2.c, b.r, b.c, planeZ, stackingMode)
  ) {
    const pts = [startPt, c2, endPt];
    const cand: ConnectionPath = { points: pts, turns: 1, length: manhattanLength(pts) };
    if (!best1 || cand.length < best1.length) {
      best1 = cand;
    }
  }
  if (best1) return best1;

  // 2 turns via outer padding lane -1..rows, -1..cols
  let best2: ConnectionPath | null = null;

  for (let c = -1; c <= cols; c++) {
    if (c === a.c || c === b.c) continue;
    if (
      isClearAtHeight(board, rows, cols, a.r, c, planeZ, stackingMode) &&
      isClearAtHeight(board, rows, cols, b.r, c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, a.r, a.c, a.r, c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, a.r, c, b.r, c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, b.r, c, b.r, b.c, planeZ, stackingMode)
    ) {
      const pts = [startPt, { z: planeZ, r: a.r, c }, { z: planeZ, r: b.r, c }, endPt];
      const len = manhattanLength(pts);
      if (!best2 || len < best2.length) {
        best2 = { points: pts, turns: 2, length: len };
      }
    }
  }

  for (let r = -1; r <= rows; r++) {
    if (r === a.r || r === b.r) continue;
    if (
      isClearAtHeight(board, rows, cols, r, a.c, planeZ, stackingMode) &&
      isClearAtHeight(board, rows, cols, r, b.c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, a.r, a.c, r, a.c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, r, a.c, r, b.c, planeZ, stackingMode) &&
      isClearSegment3D(board, rows, cols, r, b.c, b.r, b.c, planeZ, stackingMode)
    ) {
      const pts = [startPt, { z: planeZ, r, c: a.c }, { z: planeZ, r, c: b.c }, endPt];
      const len = manhattanLength(pts);
      if (!best2 || len < best2.length) {
        best2 = { points: pts, turns: 2, length: len };
      }
    }
  }

  return best2;
}

export function findAllValidMoves3D(
  board: LayeredBoard,
  stackingMode: PyramidStackingMode = 'imozumi',
): MoveOption[] {
  const byTile = new Map<number, Coord[]>();
  const rows = board[0]?.length ?? 0;
  const cols = board[0]?.[0]?.length ?? 0;

  if (stackingMode === 'imozumi') {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (let z = board.length - 1; z >= 0; z--) {
          const id = board[z][r][c];
          if (id !== null) {
            let list = byTile.get(id);
            if (!list) {
              list = [];
              byTile.set(id, list);
            }
            list.push({ z, r, c });
            break;
          }
        }
      }
    }
  } else {
    for (let z = 0; z < board.length; z++) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const id = board[z][r][c];
          if (id === null) continue;
          const coord: Coord = { z, r, c };
          if (!isCellExposed(board, coord, stackingMode)) continue;
          let list = byTile.get(id);
          if (!list) {
            list = [];
            byTile.set(id, list);
          }
          list.push(coord);
        }
      }
    }
  }

  const moves: MoveOption[] = [];
  byTile.forEach((coords, tileId) => {
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const path = findConnectionPath3D(board, coords[i], coords[j], false, undefined, stackingMode);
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

function buildPairIdsForTotal(totalCells: number, customTileCount?: number | null): {
  pairIds: number[];
  usedTileIds: number[];
} {
  const totalPairs = Math.floor(totalCells / 2);

  if (customTileCount && customTileCount > 0) {
    const usableCount = Math.min(customTileCount, totalPairs);
    const available = shuffle(Array.from({ length: customTileCount }, (_, i) => i)).slice(0, usableCount);
    const pairIds: number[] = [];
    for (let i = 0; i < totalPairs; i++) {
      pairIds.push(available[i % available.length]);
    }
    const usedTileIds = Array.from(new Set(pairIds)).sort((a, b) => a - b);
    return { pairIds: shuffle(pairIds), usedTileIds };
  }

  const idealTypes = Math.min(34, Math.max(4, Math.floor(totalPairs / 2)));
  const allTypes = shuffle(Array.from({ length: 34 }, (_, i) => i)).slice(0, idealTypes);
  const pairIds: number[] = [];
  for (const t of allTypes) {
    if (pairIds.length + 2 <= totalPairs) {
      pairIds.push(t, t);
    }
  }
  let idx = 0;
  while (pairIds.length < totalPairs) {
    pairIds.push(allTypes[idx % allTypes.length]);
    idx++;
  }
  const usedTileIds = Array.from(new Set(pairIds)).sort((a, b) => a - b);
  return { pairIds: shuffle(pairIds), usedTileIds };
}

function createEmptyLayeredBoard(mask: LayoutMask): LayeredBoard {
  return Array.from({ length: mask.layers }, () =>
    Array.from({ length: mask.rows }, () => Array<number | null>(mask.cols).fill(null)),
  );
}

function verifySolution3D(
  initialBoard: LayeredBoard,
  solution: MoveOption[],
  stackingMode: PyramidStackingMode,
): boolean {
  const b = cloneLayeredBoard(initialBoard);
  for (const m of solution) {
    const path = findConnectionPath3D(b, m.a, m.b, false, undefined, stackingMode);
    if (!path) return false;
    b[m.a.z ?? 0][m.a.r][m.a.c] = null;
    b[m.b.z ?? 0][m.b.r][m.b.c] = null;
  }
  return countRemainingTiles3D(b) === 0;
}

function attemptGenerateSolvableLayer(
  board: LayeredBoard,
  layerZ: number,
  layerCells: CellPos[],
  pairIdsSlice: number[],
  shuffleBias: number,
  rows: number,
  cols: number,
  stackingMode: PyramidStackingMode,
): { a: Coord; b: Coord; tileId: number }[] | null {
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;
  const maxDist = Math.hypot(centerR, centerC) || 1;
  const placedReverse: { a: Coord; b: Coord; tileId: number }[] = [];

  for (let p = 0; p < pairIdsSlice.length; p++) {
    const tileId = pairIdsSlice[p];
    const empties: { z: number; r: number; c: number; weight: number }[] = [];

    for (const cell of layerCells) {
      if (board[layerZ][cell.r][cell.c] === null) {
        const distNorm = Math.hypot(cell.r - centerR, cell.c - centerC) / maxDist;
        const jitter = Math.random() * shuffleBias * 1.1;
        empties.push({ z: layerZ, r: cell.r, c: cell.c, weight: distNorm + jitter });
      }
    }

    if (empties.length < 2) return null;
    empties.sort((x, y) => x.weight - y.weight);

    const candidateLimit = Math.min(empties.length, 24);
    let placed = false;

    for (let i = 0; i < candidateLimit && !placed; i++) {
      const a = empties[i];
      const partnerIndices: number[] = [];
      for (let j = i + 1; j < empties.length; j++) partnerIndices.push(j);
      const order =
        shuffleBias > 0.35 ? shuffle(partnerIndices.slice(0, 32)).concat(partnerIndices.slice(32)) : partnerIndices;

      for (let k = 0; k < order.length; k++) {
        const b = empties[order[k]];
        if (findConnectionPath3D(board, a, b, true, layerZ, stackingMode)) {
          board[layerZ][a.r][a.c] = tileId;
          board[layerZ][b.r][b.c] = tileId;
          placedReverse.push({
            a: { z: layerZ, r: a.r, c: a.c },
            b: { z: layerZ, r: b.r, c: b.c },
            tileId,
          });
          placed = true;
          break;
        }
      }
    }

    if (!placed) return null;
  }

  return placedReverse;
}

function generateSolvableLayered(
  mask: LayoutMask,
  difficultyId: DifficultyId,
  customTileCount?: number | null,
): GeneratedLayeredGame {
  const cfg = getDifficultyConfig(difficultyId);
  const { pairIds, usedTileIds } = buildPairIdsForTotal(mask.totalCells, customTileCount);
  const stackingMode = mask.stackingMode;

  const cellsByLayer: CellPos[][] = Array.from({ length: mask.layers }, () => []);
  for (const cell of mask.cells) {
    cellsByLayer[cell.z].push(cell);
  }

  for (let attempt = 0; attempt < 36; attempt++) {
    const bias = Math.max(0, cfg.shuffleBias * (1 - Math.floor(attempt / 8) * 0.25));
    const board = createEmptyLayeredBoard(mask);
    const allPlacedReverse: { a: Coord; b: Coord; tileId: number }[] = [];
    let pairCursor = 0;
    let ok = true;

    for (let z = 0; z < mask.layers; z++) {
      const layerCells = cellsByLayer[z];
      const layerPairCount = Math.floor(layerCells.length / 2);
      const slice = pairIds.slice(pairCursor, pairCursor + layerPairCount);
      pairCursor += layerPairCount;

      const placed = attemptGenerateSolvableLayer(
        board,
        z,
        layerCells,
        slice,
        bias,
        mask.rows,
        mask.cols,
        stackingMode,
      );
      if (!placed) {
        ok = false;
        break;
      }
      allPlacedReverse.push(...placed);
    }

    if (!ok) continue;

    const sim = cloneLayeredBoard(board);
    const solution: MoveOption[] = [];
    let valid = true;
    for (let i = allPlacedReverse.length - 1; i >= 0; i--) {
      const step = allPlacedReverse[i];
      const path = findConnectionPath3D(sim, step.a, step.b, false, undefined, stackingMode);
      if (!path) {
        valid = false;
        break;
      }
      solution.push({ a: step.a, b: step.b, tileId: step.tileId, path });
      sim[step.a.z ?? 0][step.a.r][step.a.c] = null;
      sim[step.b.z ?? 0][step.b.r][step.b.c] = null;
    }

    if (valid && countRemainingTiles3D(sim) === 0 && verifySolution3D(board, solution, stackingMode)) {
      return {
        board,
        solution,
        layers: mask.layers,
        rows: mask.rows,
        cols: mask.cols,
        totalCells: mask.totalCells,
        usedTileIds,
        boardMode: 'solvable',
        layoutLabel: mask.label,
        stackingMode,
        maxAchievablePairs: solution.length,
        isFullClearable: true,
        isExactMax: true,
      };
    }
  }

  // Deterministic interior-outward layered fallback
  const board = createEmptyLayeredBoard(mask);
  const reverse: { a: Coord; b: Coord; tileId: number }[] = [];
  const centerR = (mask.rows - 1) / 2;
  const centerC = (mask.cols - 1) / 2;
  let pairCursor = 0;

  for (let z = 0; z < mask.layers; z++) {
    const lc = cellsByLayer[z]
      .slice()
      .sort((a, b) => Math.hypot(a.r - centerR, a.c - centerC) - Math.hypot(b.r - centerR, b.c - centerC));
    for (let i = 0; i + 1 < lc.length; i += 2) {
      const a = lc[i];
      const b = lc[i + 1];
      const tileId = pairIds[pairCursor++];
      board[z][a.r][a.c] = tileId;
      board[z][b.r][b.c] = tileId;
      reverse.push({ a: { z, r: a.r, c: a.c }, b: { z, r: b.r, c: b.c }, tileId });
    }
  }

  const sim = cloneLayeredBoard(board);
  const solution: MoveOption[] = [];
  for (let i = reverse.length - 1; i >= 0; i--) {
    const s = reverse[i];
    const path = findConnectionPath3D(sim, s.a, s.b, false, undefined, stackingMode);
    if (path) {
      solution.push({ a: s.a, b: s.b, tileId: s.tileId, path });
      sim[s.a.z ?? 0][s.a.r][s.a.c] = null;
      sim[s.b.z ?? 0][s.b.r][s.b.c] = null;
    } else {
      const moves = findAllValidMoves3D(sim, stackingMode);
      if (moves.length === 0) break;
      const pick = moves[0];
      solution.push(pick);
      sim[pick.a.z ?? 0][pick.a.r][pick.a.c] = null;
      sim[pick.b.z ?? 0][pick.b.r][pick.b.c] = null;
    }
  }

  const rem = countRemainingTiles3D(sim);
  return {
    board,
    solution,
    layers: mask.layers,
    rows: mask.rows,
    cols: mask.cols,
    totalCells: mask.totalCells,
    usedTileIds,
    boardMode: 'solvable',
    layoutLabel: mask.label,
    stackingMode,
    maxAchievablePairs: solution.length,
    isFullClearable: rem === 0,
    isExactMax: rem === 0,
  };
}

export function findBestSolution3D(
  initialBoard: LayeredBoard,
  maxNodes = 4000,
  rollouts = 22,
  stackingMode: PyramidStackingMode = 'imozumi',
): { bestMoves: MoveOption[]; isFullClear: boolean; exhausted: boolean } {
  const targetPairs = countRemainingTiles3D(initialBoard) / 2;
  if (targetPairs === 0) {
    return { bestMoves: [], isFullClear: true, exhausted: true };
  }

  let bestMoves: MoveOption[] = [];

  for (let run = 0; run < rollouts; run++) {
    const b = cloneLayeredBoard(initialBoard);
    const seq: MoveOption[] = [];

    while (seq.length < targetPairs) {
      const moves = findAllValidMoves3D(b, stackingMode);
      if (moves.length === 0) break;

      const counts = getTileCounts3D(b);
      const scored = moves.map((m) => {
        const c = counts.get(m.tileId) ?? 0;
        const heightBonus = -((m.a.z ?? 0) + (m.b.z ?? 0)) * 1.4;
        const jitter = run === 0 ? 0 : Math.random() * 6.5;
        const score = (c === 2 ? -8 : 0) + heightBonus + m.path.turns * 1.5 + m.path.length * 0.07 + jitter;
        return { m, score };
      });
      scored.sort((x, y) => x.score - y.score);
      const pick = scored[0].m;
      seq.push(pick);
      b[pick.a.z ?? 0][pick.a.r][pick.a.c] = null;
      b[pick.b.z ?? 0][pick.b.r][pick.b.c] = null;
    }

    if (seq.length > bestMoves.length) {
      bestMoves = seq;
      if (bestMoves.length === targetPairs) {
        return { bestMoves, isFullClear: true, exhausted: true };
      }
    }
  }

  const board = cloneLayeredBoard(initialBoard);
  const pathStack: MoveOption[] = [];
  const visited = new Set<string>();
  let nodes = 0;
  let foundFull = false;

  const hashBoard = (): string => {
    let s = '';
    for (let z = 0; z < board.length; z++) {
      for (let r = 0; r < board[z].length; r++) {
        for (let c = 0; c < board[z][r].length; c++) {
          const v = board[z][r][c];
          s += v === null ? '.' : String.fromCharCode(48 + (v % 70));
        }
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

    const moves = findAllValidMoves3D(board, stackingMode);
    if (moves.length === 0) {
      if (pathStack.length > bestMoves.length) {
        bestMoves = pathStack.slice();
      }
      return false;
    }

    const key = hashBoard();
    if (visited.has(key)) return false;
    visited.add(key);

    const counts = getTileCounts3D(board);
    moves.sort((m1, m2) => {
      const c1 = counts.get(m1.tileId) ?? 0;
      const c2 = counts.get(m2.tileId) ?? 0;
      const h1 = -((m1.a.z ?? 0) + (m1.b.z ?? 0)) * 1.4;
      const h2 = -((m2.a.z ?? 0) + (m2.b.z ?? 0)) * 1.4;
      return (
        ((c1 === 2 ? -10 : 0) + h1 + m1.path.turns * 1.6) -
        ((c2 === 2 ? -10 : 0) + h2 + m2.path.turns * 1.6)
      );
    });

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      board[m.a.z ?? 0][m.a.r][m.a.c] = null;
      board[m.b.z ?? 0][m.b.r][m.b.c] = null;
      pathStack.push(m);
      if (pathStack.length > bestMoves.length) {
        bestMoves = pathStack.slice();
      }
      if (dfs(remainingPairs - 1)) return true;
      pathStack.pop();
      board[m.a.z ?? 0][m.a.r][m.a.c] = m.tileId;
      board[m.b.z ?? 0][m.b.r][m.b.c] = m.tileId;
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

function generateDeadlockLayered(
  mask: LayoutMask,
  customTileCount?: number | null,
): GeneratedLayeredGame {
  const stackingMode = mask.stackingMode;
  const { pairIds, usedTileIds } = buildPairIdsForTotal(mask.totalCells, customTileCount);

  const buildRandom = (): LayeredBoard => {
    const board = createEmptyLayeredBoard(mask);
    const tiles = shuffle(pairIds.flatMap((id) => [id, id]));
    let idx = 0;
    for (const cell of mask.cells) {
      board[cell.z][cell.r][cell.c] = tiles[idx++];
    }
    return board;
  };

  let board = buildRandom();
  for (let attempt = 0; attempt < 12; attempt++) {
    if (findAllValidMoves3D(board, stackingMode).length >= 3) break;
    board = buildRandom();
  }

  const maxNodes = mask.totalCells >= 120 ? 3000 : 4000;
  const rollouts = mask.totalCells >= 120 ? 20 : 28;
  const solved = findBestSolution3D(board, maxNodes, rollouts, stackingMode);

  return {
    board,
    solution: solved.bestMoves,
    layers: mask.layers,
    rows: mask.rows,
    cols: mask.cols,
    totalCells: mask.totalCells,
    usedTileIds,
    boardMode: 'deadlock',
    layoutLabel: mask.label,
    stackingMode,
    maxAchievablePairs: solved.bestMoves.length,
    isFullClearable: solved.isFullClear,
    isExactMax: solved.exhausted,
  };
}

export function generateLayeredGame(
  difficultyId: DifficultyId,
  boardMode: BoardMode,
  layout: LayoutConfig,
  customTileCount?: number | null,
): GeneratedLayeredGame {
  const cfg = getDifficultyConfig(difficultyId);
  const mask = buildLayoutMask(cfg.rows, cfg.cols, layout);
  if (boardMode === 'deadlock') {
    return generateDeadlockLayered(mask, customTileCount);
  }
  return generateSolvableLayered(mask, difficultyId, customTileCount);
}

export function replayLayeredBoardToStep(
  initialBoard: LayeredBoard,
  moves: Pick<MoveOption, 'a' | 'b'>[],
  count: number,
): LayeredBoard {
  const b = cloneLayeredBoard(initialBoard);
  const limit = Math.min(Math.max(0, count), moves.length);
  for (let i = 0; i < limit; i++) {
    b[moves[i].a.z ?? 0][moves[i].a.r][moves[i].a.c] = null;
    b[moves[i].b.z ?? 0][moves[i].b.r][moves[i].b.c] = null;
  }
  return b;
}
