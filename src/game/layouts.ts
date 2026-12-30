export type LayoutType = 'standard' | 'clusters' | 'pyramid' | 'clusters_pyramid';
export type PyramidStackingMode = 'imozumi' | 'umazumi';

export interface LayoutConfig {
  type: LayoutType;
  clusterCount: 2 | 3 | 4;
  pyramidLayers: 2 | 3 | 4 | 5;
  pyramidStacking: PyramidStackingMode;
}

export interface CellPos {
  z: number;
  r: number;
  c: number;
}

export interface LayoutMask {
  rows: number;
  cols: number;
  layers: number;
  /** Valid occupied coordinates ordered from bottom layer (z=0) to top layer */
  cells: CellPos[];
  totalCells: number;
  label: string;
  stackingMode: PyramidStackingMode;
}

interface Rect {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export const DEFAULT_LAYOUT: LayoutConfig = {
  type: 'standard',
  clusterCount: 2,
  pyramidLayers: 3,
  pyramidStacking: 'imozumi',
};

/**
 * Returns the continuous grid offset for layer `z`.
 * - imozumi (芋積み): 0 on every layer (vertical columns aligned)
 * - umazumi (馬積み): odd layers shift by +0.5 in both row and column (staggered brick bond)
 */
export function getLayerShift(z: number, stackingMode: PyramidStackingMode = 'imozumi'): number {
  if (stackingMode === 'umazumi' && z % 2 === 1) return 0.5;
  return 0;
}

export function getTileCenter(
  z: number,
  r: number,
  c: number,
  stackingMode: PyramidStackingMode = 'imozumi',
): { r: number; c: number } {
  const shift = getLayerShift(z, stackingMode);
  return { r: r + 0.5 + shift, c: c + 0.5 + shift };
}

export function formatStackingLabel(mode: PyramidStackingMode): string {
  return mode === 'umazumi' ? '馬積み' : '芋積み';
}

function makeStandardMask(rows: number, cols: number): LayoutMask {
  const cells: CellPos[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ z: 0, r, c });
    }
  }
  return {
    rows,
    cols,
    layers: 1,
    cells,
    totalCells: cells.length,
    label: '通常',
    stackingMode: 'imozumi',
  };
}

function getClusterRects(
  baseRows: number,
  baseCols: number,
  clusterCount: 2 | 3 | 4,
): { rows: number; cols: number; rects: Rect[] } {
  if (clusterCount === 2) {
    const leftW = Math.floor(baseCols / 2);
    const rightW = baseCols - leftW;
    return {
      rows: baseRows,
      cols: leftW + 1 + rightW,
      rects: [
        { r0: 0, r1: baseRows, c0: 0, c1: leftW },
        { r0: 0, r1: baseRows, c0: leftW + 1, c1: leftW + 1 + rightW },
      ],
    };
  }
  if (clusterCount === 3) {
    const leftW = Math.max(3, Math.floor(baseCols / 2));
    const rightW = Math.max(3, baseCols - leftW);
    const topH = Math.max(2, Math.floor(baseRows / 2));
    const botH = Math.max(2, baseRows - topH);
    const rows = topH + 1 + botH;
    const cols = leftW + 1 + rightW;
    return {
      rows,
      cols,
      rects: [
        { r0: 0, r1: rows, c0: 0, c1: leftW },
        { r0: 0, r1: topH, c0: leftW + 1, c1: cols },
        { r0: topH + 1, r1: rows, c0: leftW + 1, c1: cols },
      ],
    };
  }
  // 4 islands (2x2) separated by a cross-shaped corridor
  const topH = Math.floor(baseRows / 2);
  const botH = baseRows - topH;
  const leftW = Math.floor(baseCols / 2);
  const rightW = baseCols - leftW;
  const rows = topH + 1 + botH;
  const cols = leftW + 1 + rightW;
  return {
    rows,
    cols,
    rects: [
      { r0: 0, r1: topH, c0: 0, c1: leftW },
      { r0: 0, r1: topH, c0: leftW + 1, c1: cols },
      { r0: topH + 1, r1: rows, c0: 0, c1: leftW },
      { r0: topH + 1, r1: rows, c0: leftW + 1, c1: cols },
    ],
  };
}

function makeClustersMask(baseRows: number, baseCols: number, clusterCount: 2 | 3 | 4): LayoutMask {
  const { rows, cols, rects } = getClusterRects(baseRows, baseCols, clusterCount);
  const cells: CellPos[] = [];

  for (const rect of rects) {
    for (let r = rect.r0; r < rect.r1; r++) {
      for (let c = rect.c0; c < rect.c1; c++) {
        cells.push({ z: 0, r, c });
      }
    }
  }

  if (cells.length % 2 !== 0) {
    cells.pop();
  }

  return {
    rows,
    cols,
    layers: 1,
    cells,
    totalCells: cells.length,
    label: `塊（${clusterCount}分割）`,
    stackingMode: 'imozumi',
  };
}

/**
 * Ensures every layer has an even number of cells while preferring to drop
 * outer cells with the fewest upper-layer overlaps so every upper tile remains firmly supported.
 */
function trimOddLayersSafely(
  layerRects: Rect[],
  stackingMode: PyramidStackingMode,
): CellPos[] {
  const layerCellsList: CellPos[][] = layerRects.map((rect, z) => {
    const list: CellPos[] = [];
    for (let r = rect.r0; r < rect.r1; r++) {
      for (let c = rect.c0; c < rect.c1; c++) {
        list.push({ z, r, c });
      }
    }
    return list;
  });

  for (let z = layerCellsList.length - 1; z >= 0; z--) {
    const list = layerCellsList[z];
    if (list.length % 2 === 0) continue;

    const upper = z + 1 < layerCellsList.length ? layerCellsList[z + 1] : [];
    const rect = layerRects[z];
    const midR = (rect.r0 + rect.r1 - 1) / 2;
    const midC = (rect.c0 + rect.c1 - 1) / 2;

    let bestIdx = list.length - 1;
    let bestOverlap = Infinity;
    let bestDist = -1;

    for (let i = 0; i < list.length; i++) {
      const cell = list[i];
      const cc = getTileCenter(cell.z, cell.r, cell.c, stackingMode);
      let overlaps = 0;
      for (const u of upper) {
        const uc = getTileCenter(u.z, u.r, u.c, stackingMode);
        if (Math.abs(uc.r - cc.r) < 0.99 && Math.abs(uc.c - cc.c) < 0.99) {
          overlaps++;
        }
      }
      const dist = Math.hypot(cell.r - midR, cell.c - midC);
      if (overlaps < bestOverlap || (overlaps === bestOverlap && dist > bestDist)) {
        bestOverlap = overlaps;
        bestDist = dist;
        bestIdx = i;
      }
    }

    list.splice(bestIdx, 1);
  }

  const cells: CellPos[] = [];
  for (const list of layerCellsList) {
    cells.push(...list);
  }
  return cells;
}

/**
 * Builds pyramid layer rects inside a single bounding rect:
 * - imozumi (芋積み): shrinks inward on both sides, aligned straight on lower columns
 * - umazumi (馬積み): shifts odd layers by +0.5 and shrinks 1 row & 1 col per step
 *   so every upper tile bridges squarely across the seam of the lower tiles
 */
function buildPyramidCellsForRect(
  baseRect: Rect,
  targetLayers: number,
  stackingMode: PyramidStackingMode,
): { cells: CellPos[]; layers: number } {
  const layerRects: Rect[] = [];
  let { r0, r1, c0, c1 } = baseRect;

  if (stackingMode === 'umazumi') {
    for (let z = 0; z < targetLayers; z++) {
      const h = r1 - r0;
      const w = c1 - c0;
      if (h < 1 || w < 1 || h * w < 2) break;
      layerRects.push({ r0, r1, c0, c1 });

      // Parity step preserves strict containment inside the previous layer footprint:
      // even -> odd (shift +0.5): trim max bounds by 1
      // odd -> even (shift 0):   trim min bounds by 1
      if (z % 2 === 0) {
        if (h >= 2) r1 -= 1;
        else break;
        if (w >= 2) c1 -= 1;
        else break;
      } else {
        if (h >= 2) r0 += 1;
        else break;
        if (w >= 2) c0 += 1;
        else break;
      }
    }
  } else {
    for (let z = 0; z < targetLayers; z++) {
      const h = r1 - r0;
      const w = c1 - c0;
      if (h < 1 || w < 1 || h * w < 2) break;
      layerRects.push({ r0, r1, c0, c1 });

      const canShrinkBothSidesR = h >= 4;
      const canShrinkBothSidesC = w >= 4;

      if (canShrinkBothSidesR && canShrinkBothSidesC) {
        r0 += 1;
        r1 -= 1;
        c0 += 1;
        c1 -= 1;
      } else {
        let shrank = false;
        if (canShrinkBothSidesR) {
          r0 += 1;
          r1 -= 1;
          shrank = true;
        } else if (h >= 3) {
          r0 += 1;
          shrank = true;
        }
        if (canShrinkBothSidesC) {
          c0 += 1;
          c1 -= 1;
          shrank = true;
        } else if (w >= 3) {
          c0 += 1;
          shrank = true;
        }
        if (!shrank) break;
      }
    }
  }

  const cells = trimOddLayersSafely(layerRects, stackingMode);
  return { cells, layers: layerRects.length };
}

function makePyramidMask(
  baseRows: number,
  baseCols: number,
  targetLayers: 2 | 3 | 4 | 5,
  stackingMode: PyramidStackingMode,
): LayoutMask {
  const { cells, layers } = buildPyramidCellsForRect(
    { r0: 0, r1: baseRows, c0: 0, c1: baseCols },
    targetLayers,
    stackingMode,
  );
  return {
    rows: baseRows,
    cols: baseCols,
    layers,
    cells,
    totalCells: cells.length,
    label: `ピラミッド（${layers}段・${formatStackingLabel(stackingMode)}）`,
    stackingMode,
  };
}

function makeClustersPyramidMask(
  baseRows: number,
  baseCols: number,
  clusterCount: 2 | 3 | 4,
  targetLayers: 2 | 3 | 4 | 5,
  stackingMode: PyramidStackingMode,
): LayoutMask {
  const { rows, cols, rects } = getClusterRects(baseRows, baseCols, clusterCount);
  const allCells: CellPos[] = [];
  let maxLayers = 1;

  for (const rect of rects) {
    const island = buildPyramidCellsForRect(rect, targetLayers, stackingMode);
    allCells.push(...island.cells);
    if (island.layers > maxLayers) maxLayers = island.layers;
  }

  allCells.sort((a, b) => a.z - b.z || a.r - b.r || a.c - b.c);

  return {
    rows,
    cols,
    layers: maxLayers,
    cells: allCells,
    totalCells: allCells.length,
    label: `塊（${clusterCount}分割）×ピラミッド（${maxLayers}段・${formatStackingLabel(stackingMode)}）`,
    stackingMode,
  };
}

export function buildLayoutMask(baseRows: number, baseCols: number, layout: LayoutConfig): LayoutMask {
  if (layout.type === 'clusters') {
    return makeClustersMask(baseRows, baseCols, layout.clusterCount);
  }
  if (layout.type === 'pyramid') {
    return makePyramidMask(baseRows, baseCols, layout.pyramidLayers, layout.pyramidStacking);
  }
  if (layout.type === 'clusters_pyramid') {
    return makeClustersPyramidMask(
      baseRows,
      baseCols,
      layout.clusterCount,
      layout.pyramidLayers,
      layout.pyramidStacking,
    );
  }
  return makeStandardMask(baseRows, baseCols);
}

export function formatLayoutLabel(layout: LayoutConfig): string {
  const stack = formatStackingLabel(layout.pyramidStacking);
  if (layout.type === 'clusters') return `塊・${layout.clusterCount}分割`;
  if (layout.type === 'pyramid') return `ピラミッド・${layout.pyramidLayers}段（${stack}）`;
  if (layout.type === 'clusters_pyramid') {
    return `塊${layout.clusterCount}×ピラミッド${layout.pyramidLayers}段（${stack}）`;
  }
  return '通常フラット';
}
