import React from 'react';
import { ConnectionPath, Coord } from '../game/engine';
import { PyramidStackingMode, getLayerShift } from '../game/layouts';
import { LayeredBoard, isCellExposed, sameCoord3D } from '../game/layeredEngine';
import { CustomTileItem } from '../game/mediaExtractor';
import { TileArt } from '../game/TileArt';
import { getTileDef } from '../game/tiles';

interface BoardViewProps {
  board: LayeredBoard;
  stackingMode?: PyramidStackingMode;
  dimCoveredTilesUmazumi?: boolean;
  selected?: Coord | null;
  hintPair?: { a: Coord; b: Coord; path: ConnectionPath } | null;
  activePath?: ConnectionPath | null;
  activePathTone?: 'match' | 'hint' | 'review';
  mismatchPair?: [Coord, Coord] | null;
  reviewHighlight?: { a: Coord; b: Coord; path: ConnectionPath } | null;
  customTiles?: CustomTileItem[] | null;
  highlightedTileId?: number | null;
  interactive?: boolean;
  showCoords?: boolean;
  onTileClick?: (coord: Coord) => void;
  /** Optional custom max width constraint so review view fits comfortably */
  compact?: boolean;
}

/**
 * Renders a Shisen-Sho board (flat, clustered islands, or 3D stacked pyramid)
 * surrounded by a 1-cell virtual border lane where outer orthogonal paths route.
 */
export const BoardView: React.FC<BoardViewProps> = ({
  board,
  stackingMode = 'imozumi',
  dimCoveredTilesUmazumi = true,
  selected = null,
  hintPair = null,
  activePath = null,
  activePathTone = 'match',
  mismatchPair = null,
  reviewHighlight = null,
  customTiles = null,
  highlightedTileId = null,
  interactive = true,
  showCoords = false,
  onTileClick,
  compact = false,
}) => {
  const layers = board.length;
  const rows = board[0]?.length ?? 0;
  const cols = board[0]?.[0]?.length ?? 0;

  // Virtual SVG coordinate grid: each tile cell is 100×128 units.
  // Outer padding lane keeps -1 / rows / cols routes crisp and readable.
  const cellW = 100;
  const cellH = 128;
  const padX = 58;
  const padY = 58;

  // Subtle 3D stacked offset per layer (upper tiles shift left-up to reveal depth beneath)
  const elevX = layers > 1 ? 10 : 0;
  const elevY = layers > 1 ? 13 : 0;
  const extraLeft = Math.max(0, layers - 1) * elevX;
  const extraTop = Math.max(0, layers - 1) * elevY;

  const totalW = cols * cellW + padX * 2 + extraLeft;
  const totalH = rows * cellH + padY * 2 + extraTop;

  const insetX = cols >= 16 ? 4 : 5;
  const insetY = cols >= 16 ? 4 : 5;

  const coordToSvg = (pt: Coord) => {
    const z = pt.z ?? 0;
    const shift = getLayerShift(z, stackingMode);
    let x: number;
    if (pt.c === -1) x = padX * 0.42 + extraLeft + shift * cellW - z * elevX;
    else if (pt.c === cols) x = padX + extraLeft + (cols + shift) * cellW + padX * 0.58 - z * elevX;
    else x = padX + extraLeft + (pt.c + shift + 0.5) * cellW - z * elevX;

    let y: number;
    if (pt.r === -1) y = padY * 0.42 + extraTop + shift * cellH - z * elevY;
    else if (pt.r === rows) y = padY + extraTop + (rows + shift) * cellH + padY * 0.58 - z * elevY;
    else y = padY + extraTop + (pt.r + shift + 0.5) * cellH - z * elevY;

    return { x, y };
  };

  const displayPath = activePath ?? reviewHighlight?.path ?? hintPair?.path ?? null;
  const pathPoints = displayPath ? displayPath.points.map(coordToSvg) : [];
  const polylineStr = pathPoints.map((p) => `${p.x},${p.y}`).join(' ');

  const strokeColor =
    activePathTone === 'hint'
      ? '#f5b83d'
      : activePathTone === 'review'
        ? '#f2be4f'
        : '#ffe07d';

  const gridLeftPct = ((padX + extraLeft) / totalW) * 100;
  const gridRightPct = (padX / totalW) * 100;
  const gridTopPct = ((padY + extraTop) / totalH) * 100;
  const gridBottomPct = (padY / totalH) * 100;
  const padTopHeightPct = (padY / totalH) * 100;
  const padLeftWidthPct = (padX / totalW) * 100;

  // Responsive max width tuned per board aspect ratio so large grids fit cleanly without overflow
  const maxWidthClass = compact
    ? cols >= 16
      ? 'max-w-[920px]'
      : cols >= 13
        ? 'max-w-[820px]'
        : 'max-w-[700px]'
    : cols >= 16
      ? 'max-w-[1160px]'
      : cols >= 13
        ? 'max-w-[1000px]'
        : cols >= 11
          ? 'max-w-[880px]'
          : 'max-w-[740px]';

  const customTileMap = React.useMemo(() => {
    if (!customTiles || customTiles.length === 0) return null;
    const map = new Map<number, CustomTileItem>();
    for (const t of customTiles) {
      map.set(t.id, t);
    }
    return map;
  }, [customTiles]);

  const svgZIndex = 10 + layers * 2 + 10;

  return (
    <div className={`relative w-full mx-auto select-none ${maxWidthClass}`}>
      <div
        className="relative w-full rounded-xl bg-black/20 ring-1 ring-white/10 shadow-[inset_0_2px_20px_rgba(0,0,0,0.45)]"
        style={{ aspectRatio: `${totalW} / ${totalH}` }}
      >
        {/* Optional subtle axis coordinate markers for Review / Solution mode */}
        {showCoords && (
          <>
            <div
              className="pointer-events-none absolute top-0 flex items-center text-[10px] font-mono text-emerald-100/45"
              style={{
                left: `${gridLeftPct}%`,
                right: `${gridRightPct}%`,
                height: `${padTopHeightPct}%`,
                top: `${(extraTop / totalH) * 100}%`,
              }}
            >
              {Array.from({ length: cols }, (_, c) => (
                <div key={c} className="flex-1 text-center tabular-nums">
                  {c + 1}
                </div>
              ))}
            </div>
            <div
              className="pointer-events-none absolute flex flex-col items-center justify-center text-[10px] font-mono text-emerald-100/45"
              style={{
                left: `${(extraLeft / totalW) * 100}%`,
                top: `${gridTopPct}%`,
                bottom: `${gridBottomPct}%`,
                width: `${padLeftWidthPct}%`,
              }}
            >
              {Array.from({ length: rows }, (_, r) => (
                <div key={r} className="flex-1 flex items-center justify-center tabular-nums">
                  {r + 1}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Layered Tiles (rendered bottom z=0 to top z=layers-1) */}
        {board.map((layer, z) =>
          layer.map((row, r) =>
            row.map((tileId, c) => {
              if (tileId === null) return null;

              const coord: Coord = { z, r, c };
              const exposed = isCellExposed(board, coord, stackingMode);
              const isSelected = sameCoord3D(selected, coord);
              const isHint = Boolean(
                hintPair && (sameCoord3D(hintPair.a, coord) || sameCoord3D(hintPair.b, coord)),
              );
              const isReview = Boolean(
                reviewHighlight &&
                  (sameCoord3D(reviewHighlight.a, coord) || sameCoord3D(reviewHighlight.b, coord)),
              );
              const isMismatch = Boolean(
                mismatchPair &&
                  (sameCoord3D(mismatchPair[0], coord) || sameCoord3D(mismatchPair[1], coord)),
              );
              const isStripHighlight =
                highlightedTileId !== null &&
                tileId === highlightedTileId &&
                exposed &&
                !isSelected &&
                !isHint &&
                !isReview &&
                !isMismatch;
              const isStripDimmed =
                highlightedTileId !== null &&
                tileId !== highlightedTileId &&
                !isSelected &&
                !isHint &&
                !isReview &&
                !isMismatch;

              const customTile = customTileMap?.get(tileId) ?? null;
              const tileLabel = customTile ? customTile.name : getTileDef(tileId).name;

              const stateClass = isMismatch
                ? 'tile-face-mismatch'
                : isSelected
                  ? 'tile-face-selected'
                  : isReview
                    ? 'tile-face-review-active'
                    : isHint
                      ? 'tile-face-hint'
                      : isStripHighlight
                        ? 'tile-face ring-2 ring-amber-300 shadow-[0_0_16px_rgba(245,199,93,0.75)]'
                        : exposed
                          ? `tile-face ${interactive ? 'hover:-translate-y-0.5 hover:brightness-[1.03]' : ''}`
                          : stackingMode === 'umazumi' && !dimCoveredTilesUmazumi
                            ? 'tile-face'
                            : 'tile-face brightness-[0.72] saturate-[0.82]';

              const shift = getLayerShift(z, stackingMode);
              const x = padX + extraLeft + (c + shift) * cellW - z * elevX;
              const y = padY + extraTop + (r + shift) * cellH - z * elevY;
              const canClick = interactive && exposed;
              const zIndex = 10 + z * 2 + (isSelected || isHint || isReview || isMismatch ? 1 : 0);

              return (
                <button
                  key={`${z}-${r}-${c}`}
                  type="button"
                  disabled={!canClick}
                  onClick={() => onTileClick?.(coord)}
                  aria-label={`${tileLabel} (${layers > 1 ? `${z + 1}段 ` : ''}${r + 1}行${c + 1}列)`}
                  aria-pressed={isSelected}
                  style={{
                    left: `${((x + insetX) / totalW) * 100}%`,
                    top: `${((y + insetY) / totalH) * 100}%`,
                    width: `${((cellW - insetX * 2) / totalW) * 100}%`,
                    height: `${((cellH - insetY * 2) / totalH) * 100}%`,
                    zIndex,
                    boxShadow:
                      layers > 1 && z > 0 && !isSelected && !isHint && !isReview && !isMismatch && !isStripHighlight
                        ? `${Math.min(7, z * 2 + 2)}px ${Math.min(9, z * 2 + 3)}px ${Math.min(12, z * 3 + 4)}px rgba(4, 16, 12, 0.58)`
                        : undefined,
                  }}
                  className={`tile-anim absolute flex items-center justify-center rounded-[12%] p-[0.3%] transition-[transform,opacity,box-shadow,filter] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${stateClass} ${
                    isStripDimmed ? 'opacity-55' : ''
                  } ${canClick ? 'cursor-pointer active:translate-y-0' : 'cursor-default'}`}
                >
                  <div className="w-full h-full p-[6%] flex items-center justify-center overflow-hidden rounded-[10%]">
                    {customTile ? (
                      <img
                        src={customTile.dataUrl}
                        alt={customTile.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover rounded-[8%] pointer-events-none"
                      />
                    ) : (
                      <TileArt tileId={tileId} className="w-full h-full pointer-events-none" />
                    )}
                  </div>
                </button>
              );
            }),
          ),
        )}

        {/* Orthogonal Connecting Line SVG Overlay */}
        {displayPath && pathPoints.length >= 2 && (
          <svg
            viewBox={`0 0 ${totalW} ${totalH}`}
            className="pointer-events-none absolute inset-0 w-full h-full"
            style={{ zIndex: svgZIndex }}
            preserveAspectRatio="none"
          >
            <polyline
              points={polylineStr}
              fill="none"
              stroke="rgba(11, 32, 24, 0.85)"
              strokeWidth={18}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={polylineStr}
              fill="none"
              stroke={strokeColor}
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {pathPoints.map((pt, idx) => {
              const isEndpoint = idx === 0 || idx === pathPoints.length - 1;
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={isEndpoint ? 11 : 6.5}
                  fill={isEndpoint ? strokeColor : '#fff6d6'}
                  stroke="#0b2018"
                  strokeWidth={3.5}
                />
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};
