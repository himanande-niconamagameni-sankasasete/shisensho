import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Minus, Plus, X, ZoomIn } from 'lucide-react';
import { CustomTileItem, formatMs } from '../game/mediaExtractor';
import { TileArt } from '../game/TileArt';
import { TILE_DEFS } from '../game/tiles';

interface TileGalleryModalProps {
  customTiles: CustomTileItem[];
  defaultTab?: 'custom' | 'standard';
  origin?: 'standard' | 'secret';
  onClose: () => void;
}

interface GalleryItem {
  id: number;
  name: string;
  meta: string;
  customDataUrl?: string;
}

const ZOOM_PRESETS: { label: string; px: number }[] = [
  { label: '小', px: 64 },
  { label: '中', px: 108 },
  { label: '大', px: 164 },
  { label: '特大', px: 224 },
];

const GALLERY_ZOOM_KEY = 'shisensho_gallery_zoom_v1';

const SUIT_LABELS: Record<string, string> = {
  man: '萬子',
  pin: '筒子',
  sou: '索子',
  wind: '風牌',
  dragon: '三元牌',
};

export const TileGalleryModal: React.FC<TileGalleryModalProps> = ({
  customTiles,
  defaultTab,
  origin = 'standard',
  onClose,
}) => {
  const backLabel = origin === 'secret' ? '裏モード設定に戻る' : '標準設定に戻る';
  const hasCustom = customTiles.length > 0;
  const [tab, setTab] = useState<'custom' | 'standard'>(
    defaultTab ?? (hasCustom ? 'custom' : 'standard'),
  );
  const [zoomPx, setZoomPx] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(GALLERY_ZOOM_KEY));
      if (Number.isFinite(saved) && saved >= 48 && saved <= 280) return Math.round(saved);
    } catch {
      // ignore storage errors
    }
    return 128;
  });
  const [spotlightIndex, setSpotlightIndex] = useState<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(GALLERY_ZOOM_KEY, String(zoomPx));
    } catch {
      // ignore storage errors
    }
  }, [zoomPx]);

  useEffect(() => {
    if (tab === 'custom' && !hasCustom) {
      setTab('standard');
    }
  }, [tab, hasCustom]);

  const items: GalleryItem[] = useMemo(() => {
    if (tab === 'custom' && hasCustom) {
      return customTiles.map((t) => ({
        id: t.id,
        name: t.name,
        meta:
          t.sourceType === 'video' && t.videoTimeMs !== undefined
            ? `動画 · ${formatMs(t.videoTimeMs)}`
            : '画像',
        customDataUrl: t.dataUrl,
      }));
    }
    return TILE_DEFS.map((def) => ({
      id: def.id,
      name: def.name,
      meta: SUIT_LABELS[def.suit] ?? '麻雀牌',
    }));
  }, [tab, hasCustom, customTiles]);

  const spotlightItem =
    spotlightIndex !== null && spotlightIndex >= 0 && spotlightIndex < items.length
      ? items[spotlightIndex]
      : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (spotlightIndex !== null) setSpotlightIndex(null);
        else onClose();
      } else if (spotlightIndex !== null) {
        if (e.key === 'ArrowRight') {
          setSpotlightIndex((idx) => (idx === null ? null : (idx + 1) % items.length));
        } else if (e.key === 'ArrowLeft') {
          setSpotlightIndex((idx) => (idx === null ? null : (idx - 1 + items.length) % items.length));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [spotlightIndex, items.length, onClose]);

  const clampZoom = (next: number) => Math.max(48, Math.min(280, Math.round(next)));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04140f]/94 backdrop-blur-md flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="牌の一覧拡大表示"
    >
      {/* Top Toolbar */}
      <div className="shrink-0 border-b border-white/12 bg-[#082118]/92 px-4 sm:px-6 py-3.5 space-y-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <ZoomIn className="w-4 h-4 text-amber-300" />
              <h2
                className="text-lg sm:text-xl font-bold tracking-wide text-[#F7F1E3]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                牌一覧（拡大表示）
              </h2>
            </div>

            {hasCustom && (
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-black/30 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setTab('custom');
                    setSpotlightIndex(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    tab === 'custom'
                      ? 'bg-[#e5b346] text-[#10261d] font-bold'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  裏モードの牌（{customTiles.length}種）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('standard');
                    setSpotlightIndex(null);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    tab === 'standard'
                      ? 'bg-[#e5b346] text-[#10261d] font-bold'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  標準の麻雀牌（{TILE_DEFS.length}種）
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-200"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
        </div>

        {/* Zoom Controls Row */}
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px] max-w-[540px]">
            <span className="text-xs text-emerald-100/75 whitespace-nowrap">表示サイズ</span>
            <button
              type="button"
              onClick={() => setZoomPx((p) => clampZoom(p - 16))}
              className="w-7 h-7 rounded-md bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F4EFE4] transition-colors shrink-0"
              aria-label="小さくする"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={48}
              max={280}
              step={4}
              value={zoomPx}
              onChange={(e) => setZoomPx(Number(e.target.value))}
              className="zen-slider flex-1"
              aria-label="牌一覧の表示サイズ（px）"
            />
            <button
              type="button"
              onClick={() => setZoomPx((p) => clampZoom(p + 16))}
              className="w-7 h-7 rounded-md bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F4EFE4] transition-colors shrink-0"
              aria-label="大きくする"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <span className="w-12 text-right text-xs font-mono tabular-nums text-amber-200 shrink-0">
              {zoomPx}px
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ZOOM_PRESETS.map((preset) => {
              const active = Math.abs(zoomPx - preset.px) <= 6;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setZoomPx(preset.px)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                      : 'bg-white/[0.06] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.14]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <span className="ml-2 hidden sm:inline text-[11px] text-emerald-100/55">
              牌をクリックすると単体で大きく表示
            </span>
          </div>
        </div>
      </div>

      {/* Scrollable Zoomable Grid */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div
          className="max-w-[1440px] mx-auto grid gap-3 sm:gap-4"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(${zoomPx}px, 1fr))`,
          }}
        >
          {items.map((item, idx) => (
            <button
              key={`${tab}-${item.id}`}
              type="button"
              onClick={() => setSpotlightIndex(idx)}
              className="group flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] ring-1 ring-white/10 hover:ring-amber-300/60 p-2 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <div className="w-full aspect-[3/4] rounded-[12%] tile-face p-[6%] overflow-hidden flex items-center justify-center shadow-lg">
                {item.customDataUrl ? (
                  <img
                    src={item.customDataUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-[8%] pointer-events-none"
                  />
                ) : (
                  <TileArt tileId={item.id} className="w-full h-full pointer-events-none" />
                )}
              </div>
              {zoomPx >= 72 && (
                <div className="w-full text-center min-w-0 px-0.5">
                  <div className="text-xs font-medium text-[#F4EFE4] truncate">{item.name}</div>
                  {zoomPx >= 100 && (
                    <div className="text-[10px] text-emerald-100/60 truncate tabular-nums">
                      {item.meta}
                    </div>
                  )}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Pinned Footer Return Bar */}
      <div className="shrink-0 border-t border-white/12 bg-[#082118]/92 px-4 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-emerald-100/65 tabular-nums">
            {tab === 'custom' ? '裏モードの牌' : '標準の麻雀牌'} · 全{items.length}種表示中
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] ring-1 ring-white/15 text-xs font-semibold text-[#F4EFE4] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>
        </div>
      </div>

      {/* Single-Tile Close-Up Lightbox */}
      {spotlightItem && spotlightIndex !== null && (
        <div
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
          onClick={() => setSpotlightIndex(null)}
        >
          <div
            className="relative max-w-[520px] w-full rounded-2xl bg-[#0a271d] ring-1 ring-amber-300/40 p-5 sm:p-7 flex flex-col items-center gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSpotlightIndex(null)}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-emerald-100/70 hover:text-white hover:bg-white/10"
              aria-label="単体表示を閉じる"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-xs text-emerald-100/65 font-mono tabular-nums">
              {spotlightIndex + 1} / {items.length}
            </div>

            <div className="w-full max-w-[300px] sm:max-w-[340px] aspect-[3/4] rounded-[10%] tile-face p-[5%] overflow-hidden shadow-2xl">
              {spotlightItem.customDataUrl ? (
                <img
                  src={spotlightItem.customDataUrl}
                  alt={spotlightItem.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover rounded-[8%]"
                />
              ) : (
                <TileArt tileId={spotlightItem.id} className="w-full h-full" />
              )}
            </div>

            <div className="text-center space-y-1">
              <div className="text-lg font-bold text-[#F7F1E3]">{spotlightItem.name}</div>
              <div className="text-xs text-amber-200/90 tabular-nums">{spotlightItem.meta}</div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  setSpotlightIndex((spotlightIndex - 1 + items.length) % items.length)
                }
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F4EFE4] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>前の牌</span>
              </button>
              <button
                type="button"
                onClick={() => setSpotlightIndex((spotlightIndex + 1) % items.length)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F4EFE4] transition-colors"
              >
                <span>次の牌</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSpotlightIndex(null)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-medium text-emerald-100/85 transition-colors"
              >
                <span>一覧に戻る</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-xs font-bold transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{backLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
