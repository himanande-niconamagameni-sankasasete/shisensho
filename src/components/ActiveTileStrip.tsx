import React from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { CustomTileItem } from '../game/mediaExtractor';
import { TileArt } from '../game/TileArt';
import { getTileDef } from '../game/tiles';

interface ActiveTileStripProps {
  usedTileIds: number[];
  counts: Map<number, number>;
  customTiles?: CustomTileItem[] | null;
  highlightedTileId: number | null;
  sizePx: number;
  onChangeSizePx: (px: number) => void;
  onToggleHighlight: (tileId: number) => void;
  onClearHighlight?: () => void;
  secretMode?: boolean;
}

const MIN_SIZE_PX = 28;
const MAX_SIZE_PX = 128;

/**
 * Single horizontal row below the board showing every unique tile type used in the active match
 * along with its remaining count and live size adjustment controls.
 */
export const ActiveTileStrip: React.FC<ActiveTileStripProps> = ({
  usedTileIds,
  counts,
  customTiles = null,
  highlightedTileId,
  sizePx,
  onChangeSizePx,
  onToggleHighlight,
  onClearHighlight,
  secretMode = false,
}) => {
  if (usedTileIds.length === 0) return null;

  const remainingTypes = usedTileIds.reduce((acc, id) => acc + ((counts.get(id) ?? 0) > 0 ? 1 : 0), 0);
  const clampSize = (n: number) => Math.max(MIN_SIZE_PX, Math.min(MAX_SIZE_PX, Math.round(n)));

  return (
    <section
      aria-label="使用中の牌一覧"
      className="w-full max-w-[1160px] mx-auto rounded-xl bg-[#082118]/82 ring-1 ring-white/10 px-3.5 py-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/75 tabular-nums">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#F4EFE4]">
            {secretMode ? '裏モード・使用中の牌' : '使用中の牌'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            残 {remainingTypes} / {usedTileIds.length}種
          </span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="hidden sm:inline text-emerald-100/55">タップで盤面の同種牌を強調</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Strip Display Size Controls */}
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] text-emerald-100/65 whitespace-nowrap">大きさ</span>
            <button
              type="button"
              disabled={sizePx <= MIN_SIZE_PX}
              onClick={() => onChangeSizePx(clampSize(sizePx - 8))}
              className="w-5 h-5 rounded bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-35 flex items-center justify-center text-[#F4EFE4] transition-colors"
              aria-label="一覧の牌を小さくする"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={MIN_SIZE_PX}
              max={MAX_SIZE_PX}
              step={2}
              value={sizePx}
              onChange={(e) => onChangeSizePx(clampSize(Number(e.target.value)))}
              className="zen-slider w-20 sm:w-28"
              aria-label="使用中牌一覧の表示サイズ"
            />
            <button
              type="button"
              disabled={sizePx >= MAX_SIZE_PX}
              onClick={() => onChangeSizePx(clampSize(sizePx + 8))}
              className="w-5 h-5 rounded bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-35 flex items-center justify-center text-[#F4EFE4] transition-colors"
              aria-label="一覧の牌を大きくする"
            >
              <Plus className="w-3 h-3" />
            </button>
            <span className="w-9 text-right font-mono text-[10px] text-amber-200/90 tabular-nums">
              {sizePx}px
            </span>
          </div>

          {highlightedTileId !== null && onClearHighlight && (
            <button
              type="button"
              onClick={onClearHighlight}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[11px] text-amber-200 transition-colors"
            >
              <X className="w-3 h-3" />
              <span>強調解除</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
        {usedTileIds.map((tileId) => {
          const remaining = counts.get(tileId) ?? 0;
          const isCleared = remaining === 0;
          const isHighlighted = highlightedTileId === tileId;
          const customTile = customTiles?.find((t) => t.id === tileId) ?? null;
          const label = customTile ? customTile.name : getTileDef(tileId).name;

          return (
            <button
              key={tileId}
              type="button"
              disabled={isCleared}
              onClick={() => onToggleHighlight(tileId)}
              aria-pressed={isHighlighted}
              aria-label={`${label}（${isCleared ? '取得済み' : `残り${remaining}枚`}）`}
              title={`${label}（${isCleared ? '取得済み' : `残${remaining}枚`}）`}
              className={`shrink-0 flex flex-col items-center gap-1 rounded-lg px-1 pt-1 pb-1.5 transition-[transform,opacity,box-shadow] focus-visible:outline-2 focus-visible:outline-amber-300 ${
                isCleared
                  ? 'opacity-35 cursor-default'
                  : isHighlighted
                    ? 'bg-[#e5b346]/25 ring-2 ring-[#f5c75d] -translate-y-0.5 cursor-pointer'
                    : 'bg-white/[0.04] hover:bg-white/[0.1] ring-1 ring-white/10 cursor-pointer'
              }`}
            >
              <div
                style={{ width: `${sizePx}px` }}
                className="aspect-[3/4] rounded-[12%] tile-face p-[6%] overflow-hidden flex items-center justify-center transition-[width] duration-100"
              >
                {customTile ? (
                  <img
                    src={customTile.dataUrl}
                    alt={customTile.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-[10%] pointer-events-none"
                  />
                ) : (
                  <TileArt tileId={tileId} className="w-full h-full pointer-events-none" />
                )}
              </div>
              <span
                className={`font-mono tabular-nums leading-none ${
                  sizePx >= 76 ? 'text-xs' : 'text-[10px]'
                } ${
                  isCleared
                    ? 'text-emerald-100/50'
                    : isHighlighted
                      ? 'text-amber-200 font-bold'
                      : 'text-emerald-50/85'
                }`}
              >
                {isCleared ? '済' : `残${remaining}`}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
