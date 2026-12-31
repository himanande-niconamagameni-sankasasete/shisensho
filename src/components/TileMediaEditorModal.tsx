import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Dices, Maximize2, RotateCcw, X } from 'lucide-react';
import {
  CropRect,
  CustomTileItem,
  MediaSource,
  TILE_ASPECT,
  clampCropRect,
  computeCenteredCrop,
  formatMs,
} from '../game/mediaExtractor';

interface TileMediaEditorModalProps {
  tile: CustomTileItem;
  source: MediaSource;
  onApply: (updated: CustomTileItem) => void;
  onClose: () => void;
}

type DragMode =
  | { kind: 'move'; startX: number; startY: number; origin: CropRect }
  | { kind: 'resize'; corner: 'nw' | 'ne' | 'sw' | 'se'; anchorX: number; anchorY: number }
  | { kind: 'draw'; anchorX: number; anchorY: number };

const PREVIEW_W = 132;
const PREVIEW_H = 176;

function computeMaxCropSize(natW: number, natH: number): { maxW: number; maxH: number } {
  const safeW = Math.max(1, natW);
  const safeH = Math.max(1, natH);
  const wAtFullH = (safeH * TILE_ASPECT) / safeW;
  if (wAtFullH <= 1) {
    return { maxW: wAtFullH, maxH: 1 };
  }
  const hAtFullW = safeW / (safeH * TILE_ASPECT);
  return { maxW: 1, maxH: Math.min(1, hAtFullW) };
}

function buildCropFromCorners(
  anchorX: number,
  anchorY: number,
  curX: number,
  curY: number,
  natW: number,
  natH: number,
): CropRect {
  const safeW = Math.max(1, natW);
  const safeH = Math.max(1, natH);
  const dirX = curX >= anchorX ? 1 : -1;
  const dirY = curY >= anchorY ? 1 : -1;

  // Work in pixel units so 3:4 aspect locking is mathematically exact
  const dxPx = Math.abs(curX - anchorX) * safeW;
  const dyPx = Math.abs(curY - anchorY) * safeH;
  const minPxH = Math.max(24, Math.min(safeH, safeW / TILE_ASPECT) * 0.12);

  let cropPxH = Math.max(dyPx, dxPx / TILE_ASPECT, minPxH);
  let cropPxW = cropPxH * TILE_ASPECT;

  // Clamp to distance between anchor and image edge in the drag direction
  const availPxW = dirX > 0 ? (1 - anchorX) * safeW : anchorX * safeW;
  const availPxH = dirY > 0 ? (1 - anchorY) * safeH : anchorY * safeH;

  if (cropPxW > availPxW) {
    cropPxW = availPxW;
    cropPxH = cropPxW / TILE_ASPECT;
  }
  if (cropPxH > availPxH) {
    cropPxH = availPxH;
    cropPxW = cropPxH * TILE_ASPECT;
  }

  const w = cropPxW / safeW;
  const h = cropPxH / safeH;
  const x = dirX > 0 ? anchorX : anchorX - w;
  const y = dirY > 0 ? anchorY : anchorY - h;
  return clampCropRect({ x, y, w, h });
}

export const TileMediaEditorModal: React.FC<TileMediaEditorModalProps> = ({
  tile,
  source,
  onApply,
  onClose,
}) => {
  const isVideo = tile.sourceType === 'video';
  const isRemoteUrl = source.kind === 'url';
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({
    w: tile.sourceWidth || 640,
    h: tile.sourceHeight || 480,
  });
  const [cropRect, setCropRect] = useState<CropRect>(tile.cropRect);
  const [durationMs, setDurationMs] = useState<number>(tile.videoDurationMs ?? 1000);
  const [timeMs, setTimeMs] = useState<number>(tile.videoTimeMs ?? 0);
  const [msInput, setMsInput] = useState<string>(String(tile.videoTimeMs ?? 0));
  const [mediaReady, setMediaReady] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragMode | null>(null);
  const latestSeekRef = useRef<number>(tile.videoTimeMs ?? 0);

  // Create and cleanly revoke object URL for local files, or bind URL directly for remote sources
  useEffect(() => {
    setLoadError(null);
    setMediaReady(false);
    if (source.kind === 'url') {
      setObjectUrl(source.url);
      return;
    }
    const url = URL.createObjectURL(source.file);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [source]);

  // Draw live preview thumbnail whenever cropRect / media / frame updates
  const drawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const source = isVideo ? videoRef.current : imgRef.current;
    if (!source) return;

    const srcW = isVideo
      ? (source as HTMLVideoElement).videoWidth
      : (source as HTMLImageElement).naturalWidth;
    const srcH = isVideo
      ? (source as HTMLVideoElement).videoHeight
      : (source as HTMLImageElement).naturalHeight;
    if (!srcW || !srcH) return;

    ctx.fillStyle = '#f5efe2';
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
    ctx.drawImage(
      source,
      cropRect.x * srcW,
      cropRect.y * srcH,
      Math.max(1, cropRect.w * srcW),
      Math.max(1, cropRect.h * srcH),
      0,
      0,
      PREVIEW_W,
      PREVIEW_H,
    );
  }, [cropRect, isVideo]);

  useEffect(() => {
    if (mediaReady) {
      drawPreview();
    }
  }, [mediaReady, cropRect, drawPreview]);

  // Seek live video element whenever timeMs changes
  useEffect(() => {
    if (!isVideo || !mediaReady) return;
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(durationMs, Math.round(timeMs)));
    latestSeekRef.current = clamped;
    const targetSec = clamped / 1000;
    if (Math.abs(v.currentTime - targetSec) < 0.004) {
      drawPreview();
      return;
    }
    v.currentTime = targetSec;
  }, [isVideo, mediaReady, timeMs, durationMs, drawPreview]);

  const maxCrop = useMemo(() => computeMaxCropSize(natSize.w, natSize.h), [natSize.w, natSize.h]);
  const scaleRatio = useMemo(() => {
    return Math.max(0.1, Math.min(1, cropRect.h / Math.max(0.01, maxCrop.maxH)));
  }, [cropRect.h, maxCrop.maxH]);

  const updatePointerCrop = useCallback(
    (clientX: number, clientY: number) => {
      const stage = stageRef.current;
      const drag = dragRef.current;
      if (!stage || !drag) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));

      if (drag.kind === 'move') {
        const dx = nx - drag.startX;
        const dy = ny - drag.startY;
        setCropRect(
          clampCropRect({
            x: drag.origin.x + dx,
            y: drag.origin.y + dy,
            w: drag.origin.w,
            h: drag.origin.h,
          }),
        );
      } else {
        setCropRect(buildCropFromCorners(drag.anchorX, drag.anchorY, nx, ny, natSize.w, natSize.h));
      }
    },
    [natSize.w, natSize.h],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      e.preventDefault();
      updatePointerCrop(e.clientX, e.clientY);
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [updatePointerCrop]);

  const startStageDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    dragRef.current = { kind: 'draw', anchorX: nx, anchorY: ny };
  };

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    dragRef.current = { kind: 'move', startX: nx, startY: ny, origin: cropRect };
  };

  const startResize = (
    e: React.PointerEvent<HTMLButtonElement>,
    corner: 'nw' | 'ne' | 'sw' | 'se',
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const anchorX = corner === 'nw' || corner === 'sw' ? cropRect.x + cropRect.w : cropRect.x;
    const anchorY = corner === 'nw' || corner === 'ne' ? cropRect.y + cropRect.h : cropRect.y;
    dragRef.current = { kind: 'resize', corner, anchorX, anchorY };
  };

  const handleScaleChange = (nextScale: number) => {
    const cx = cropRect.x + cropRect.w / 2;
    const cy = cropRect.y + cropRect.h / 2;
    const w = maxCrop.maxW * nextScale;
    const h = maxCrop.maxH * nextScale;
    setCropRect(
      clampCropRect({
        x: cx - w / 2,
        y: cy - h / 2,
        w,
        h,
      }),
    );
  };

  const applyTimeMs = (nextMs: number) => {
    const clamped = Math.max(0, Math.min(durationMs, Math.round(nextMs)));
    setTimeMs(clamped);
    setMsInput(String(clamped));
  };

  const handleRandomTime = () => {
    const maxSafe = Math.max(0, durationMs - 20);
    applyTimeMs(Math.round(Math.random() * maxSafe));
  };

  const handleSave = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    drawPreview();
    let dataUrl: string;
    try {
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    } catch {
      setLoadError(
        'このURLのメディアはCORS制限により保存できません。ローカルファイルとして保存してから選択してください。',
      );
      return;
    }
    onApply({
      ...tile,
      dataUrl,
      cropRect,
      sourceWidth: natSize.w,
      sourceHeight: natSize.h,
      videoTimeMs: isVideo ? timeMs : undefined,
      videoDurationMs: isVideo ? durationMs : undefined,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={isVideo ? '動画フレームと表示範囲を編集' : '画像の表示範囲を編集'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0a271d] ring-1 ring-amber-300/35 shadow-2xl p-4 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h3 className="text-base font-bold text-[#F7F1E3]">
              {isVideo ? '動画時間(ms)・表示範囲の編集' : '表示範囲をマウスドラッグで選択'}
            </h3>
            <p className="mt-0.5 text-xs text-emerald-100/70">
              {tile.name} · 枠内ドラッグで移動、四隅のハンドルで拡大縮小、枠外ドラッグで新規選択できます
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-100/70 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Editor Grid */}
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_188px] gap-5 items-start">
          {/* Interactive Source Stage */}
          <div className="space-y-3">
            <div className="rounded-xl bg-black/50 ring-1 ring-white/10 p-2 flex items-center justify-center overflow-hidden min-h-[240px]">
              {loadError ? (
                <p className="text-xs text-red-200 px-4 text-center">{loadError}</p>
              ) : (
                objectUrl && (
                  <div
                    ref={stageRef}
                    onPointerDown={startStageDraw}
                    className="relative inline-block max-w-full select-none touch-none cursor-crosshair overflow-hidden rounded-lg"
                  >
                    {isVideo ? (
                      <video
                        ref={videoRef}
                        src={objectUrl}
                        crossOrigin={isRemoteUrl ? 'anonymous' : undefined}
                        muted
                        playsInline
                        preload="auto"
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          const vw = v.videoWidth || 640;
                          const vh = v.videoHeight || 360;
                          const dur = Math.max(
                            1,
                            Math.round((Number.isFinite(v.duration) ? v.duration : 1) * 1000),
                          );
                          setNatSize({ w: vw, h: vh });
                          setDurationMs(dur);
                          const clamped = Math.max(0, Math.min(dur, Math.round(tile.videoTimeMs ?? 0)));
                          setTimeMs(clamped);
                          setMsInput(String(clamped));
                          v.currentTime = clamped / 1000;
                          setMediaReady(true);
                        }}
                        onSeeked={() => {
                          drawPreview();
                        }}
                        onError={() => {
                          setLoadError('動画を読み込めませんでした（CORS制限またはURLエラーの可能性があります）。');
                        }}
                        className="block max-w-full max-h-[54vh] w-auto h-auto pointer-events-none"
                      />
                    ) : (
                      <img
                        ref={imgRef}
                        src={objectUrl}
                        crossOrigin={isRemoteUrl ? 'anonymous' : undefined}
                        alt={tile.name}
                        draggable={false}
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          setNatSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
                          setMediaReady(true);
                        }}
                        onError={() => {
                          setLoadError('画像を読み込めませんでした（CORS制限またはURLエラーの可能性があります）。');
                        }}
                        className="block max-w-full max-h-[54vh] w-auto h-auto pointer-events-none"
                      />
                    )}

                  {/* Draggable & Resizable 3:4 Crop Box */}
                  {mediaReady && (
                    <div
                      onPointerDown={startMove}
                      style={{
                        left: `${cropRect.x * 100}%`,
                        top: `${cropRect.y * 100}%`,
                        width: `${cropRect.w * 100}%`,
                        height: `${cropRect.h * 100}%`,
                        boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                      }}
                      className="absolute border-2 border-[#f5c75d] cursor-move"
                    >
                      {/* Subtle rule-of-thirds guides */}
                      <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                        <div className="border-r border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-b border-white/25" />
                        <div className="border-r border-white/25" />
                        <div className="border-r border-white/25" />
                        <div />
                      </div>

                      {/* Corner resize handles */}
                      {(
                        [
                          { key: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                          { key: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                          { key: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
                          { key: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
                        ] as const
                      ).map(({ key, cls }) => (
                        <button
                          key={key}
                          type="button"
                          onPointerDown={(e) => startResize(e, key)}
                          aria-label={`選択枠の${key}角をドラッグしてリサイズ`}
                          className={`absolute w-4 h-4 rounded-full bg-[#f5c75d] ring-2 ring-[#0a271d] ${cls}`}
                        />
                      ))}
                    </div>
                  )}
                  </div>
                )
              )}
            </div>

            {/* Scale & Quick Reset Controls */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-emerald-100/75 whitespace-nowrap">枠サイズ</span>
              <input
                type="range"
                min={0.12}
                max={1}
                step={0.01}
                value={scaleRatio}
                onChange={(e) => handleScaleChange(Number(e.target.value))}
                className="zen-slider flex-1 min-w-[120px]"
                aria-label="選択枠のサイズ"
              />
              <button
                type="button"
                onClick={() => setCropRect(computeCenteredCrop(natSize.w, natSize.h))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-[#F4EFE4] whitespace-nowrap transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>最大中央</span>
              </button>
              <button
                type="button"
                onClick={() => setCropRect(tile.cropRect)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-[#F4EFE4] whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>元に戻す</span>
              </button>
            </div>

            {/* Video Timestamp (ms) Controls */}
            {isVideo && (
              <div className="rounded-xl bg-black/30 ring-1 ring-white/10 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-200">
                    動画時間（ms）指定
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-emerald-100/70">
                    現在 {formatMs(timeMs)} / 全体 {formatMs(durationMs)}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={durationMs}
                  step={durationMs > 30000 ? 10 : 1}
                  value={timeMs}
                  onChange={(e) => applyTimeMs(Number(e.target.value))}
                  className="zen-slider w-full"
                  aria-label="動画再生位置（ミリ秒）"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label htmlFor="editor-video-ms" className="text-xs text-emerald-100/80 whitespace-nowrap">
                      時間:
                    </label>
                    <input
                      id="editor-video-ms"
                      type="number"
                      min={0}
                      max={durationMs}
                      step={10}
                      value={msInput}
                      onChange={(e) => {
                        setMsInput(e.target.value);
                        const num = Number(e.target.value);
                        if (Number.isFinite(num) && num >= 0) {
                          setTimeMs(Math.max(0, Math.min(durationMs, Math.round(num))));
                        }
                      }}
                      onBlur={() => applyTimeMs(Number(msInput) || 0)}
                      className="w-28 px-2.5 py-1 rounded-md bg-black/45 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
                    />
                    <span className="text-xs text-emerald-100/75">ms</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {[-1000, -100, 100, 1000].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => applyTimeMs(timeMs + delta)}
                        className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono tabular-nums text-emerald-50/90 transition-colors"
                      >
                        {delta > 0 ? `+${delta}` : delta}ms
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleRandomTime}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-300/20 hover:bg-amber-300/30 ring-1 ring-amber-300/40 text-[11px] font-semibold text-amber-200 transition-colors"
                    >
                      <Dices className="w-3 h-3" />
                      <span>ランダム</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Tile Preview Column */}
          <div className="flex flex-col items-center gap-3 rounded-xl bg-black/28 ring-1 ring-white/10 p-4">
            <span className="text-xs font-semibold text-[#F4EFE4]">牌プレビュー</span>
            <div className="w-32 aspect-[3/4] rounded-[12%] tile-face p-[6%] overflow-hidden shadow-xl">
              <canvas
                ref={previewCanvasRef}
                width={PREVIEW_W}
                height={PREVIEW_H}
                className="w-full h-full object-cover rounded-[8%]"
              />
            </div>
            <div className="text-center text-[11px] text-emerald-100/65 tabular-nums space-y-0.5">
              <div>
                サイズ: {Math.round(cropRect.w * natSize.w)} × {Math.round(cropRect.h * natSize.h)} px
              </div>
              {isVideo && <div className="font-mono text-amber-200/90">{timeMs.toLocaleString()} ms</div>}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-medium text-[#F4EFE4] transition-colors"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={!mediaReady}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] disabled:opacity-45 text-[#0e261d] text-xs font-bold transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isVideo ? 'この時間・範囲で適用' : 'この範囲を適用'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
