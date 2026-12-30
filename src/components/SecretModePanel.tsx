import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Crop,
  Dices,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Video,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  CustomTileItem,
  computeCenteredCrop,
  extractTilesFromFiles,
  getFileKey,
  renderImageCrop,
  renderVideoFrameAtMs,
} from '../game/mediaExtractor';
import { TileMediaEditorModal } from './TileMediaEditorModal';

interface SecretModePanelProps {
  files: File[];
  customTiles: CustomTileItem[];
  targetCount: number;
  onChangeTargetCount: (count: number) => void;
  onChangeFiles: (files: File[]) => void;
  onChangeCustomTiles: (tiles: CustomTileItem[]) => void;
  onOpenGallery?: () => void;
}

const COUNT_PRESETS = [8, 12, 16, 20, 24];

function mergeFiles(existing: File[], incoming: File[]): File[] {
  const seen = new Set(existing.map(getFileKey));
  const next = [...existing];
  for (const file of incoming) {
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue;
    const key = getFileKey(file);
    if (!seen.has(key)) {
      seen.add(key);
      next.push(file);
    }
  }
  return next;
}

export const SecretModePanel: React.FC<SecretModePanelProps> = ({
  files,
  customTiles,
  targetCount,
  onChangeTargetCount,
  onChangeFiles,
  onChangeCustomTiles,
  onOpenGallery,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [busyTileId, setBusyTileId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seedOffset, setSeedOffset] = useState(0);
  const [editingTileId, setEditingTileId] = useState<number | null>(null);
  const [msDrafts, setMsDrafts] = useState<Record<number, string>>({});

  const fileMap = useMemo(() => {
    const map = new Map<string, File>();
    for (const f of files) map.set(getFileKey(f), f);
    return map;
  }, [files]);

  const runExtraction = useCallback(
    async (sourceFiles: File[], count: number, nextSeed: number) => {
      if (sourceFiles.length === 0) {
        onChangeCustomTiles([]);
        return;
      }
      setIsExtracting(true);
      setError(null);
      setMsDrafts({});
      try {
        const extracted = await extractTilesFromFiles(sourceFiles, count, nextSeed);
        if (extracted.length < 2) {
          setError('有効な領域を2種類以上認識できませんでした。別の画像や動画をお試しください。');
        }
        onChangeCustomTiles(extracted);
      } catch (err) {
        setError(err instanceof Error ? err.message : '画像・動画の読み込みに失敗しました');
      } finally {
        setIsExtracting(false);
      }
    },
    [onChangeCustomTiles],
  );

  const handleFilesSelected = useCallback(
    (incomingList: FileList | null) => {
      if (!incomingList || incomingList.length === 0) return;
      const incoming = Array.from(incomingList);
      const valid = incoming.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
      if (valid.length === 0) {
        setError('画像（JPG / PNG / WebP など）または動画（MP4 / WebM など）を選択してください。');
        return;
      }
      const nextFiles = mergeFiles(files, valid);
      onChangeFiles(nextFiles);
      const nextSeed = 0;
      setSeedOffset(nextSeed);
      void runExtraction(nextFiles, targetCount, nextSeed);
    },
    [files, onChangeFiles, runExtraction, targetCount],
  );

  const handleReExtract = () => {
    if (files.length === 0 || isExtracting) return;
    const nextSeed = seedOffset + 1;
    setSeedOffset(nextSeed);
    void runExtraction(files, targetCount, nextSeed);
  };

  const handleSelectCount = (nextCount: number) => {
    const clamped = Math.max(2, Math.min(34, Math.floor(nextCount)));
    onChangeTargetCount(clamped);
    if (files.length > 0 && !isExtracting) {
      void runExtraction(files, clamped, seedOffset);
    }
  };

  const handleDeleteTile = (tileId: number) => {
    const filtered = customTiles
      .filter((t) => t.id !== tileId)
      .map((t, idx) => ({ ...t, id: idx }));
    setMsDrafts({});
    if (editingTileId === tileId) setEditingTileId(null);
    onChangeCustomTiles(filtered);
  };

  const handleRemoveFile = (index: number) => {
    const nextFiles = files.filter((_, i) => i !== index);
    onChangeFiles(nextFiles);
    setMsDrafts({});
    setEditingTileId(null);
    if (nextFiles.length === 0) {
      onChangeCustomTiles([]);
      setError(null);
    } else {
      void runExtraction(nextFiles, targetCount, seedOffset);
    }
  };

  const handleClearAll = () => {
    onChangeFiles([]);
    onChangeCustomTiles([]);
    setSeedOffset(0);
    setError(null);
    setMsDrafts({});
    setEditingTileId(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleApplyVideoTimeMs = async (tile: CustomTileItem, rawMs: number) => {
    const file = fileMap.get(tile.sourceKey);
    if (!file || tile.sourceType !== 'video') return;
    const maxMs = tile.videoDurationMs ?? 0;
    const clampedMs = Math.max(0, maxMs > 0 ? Math.min(maxMs, Math.round(rawMs)) : Math.round(rawMs));

    setBusyTileId(tile.id);
    setError(null);
    try {
      const rendered = await renderVideoFrameAtMs(file, clampedMs, tile.cropRect);
      const nextTiles = customTiles.map((item) =>
        item.id === tile.id
          ? {
              ...item,
              dataUrl: rendered.dataUrl,
              cropRect: rendered.cropRect,
              videoTimeMs: rendered.clampedMs,
              videoDurationMs: rendered.durationMs,
              sourceWidth: rendered.width,
              sourceHeight: rendered.height,
            }
          : item,
      );
      onChangeCustomTiles(nextTiles);
      setMsDrafts((prev) => {
        const copy = { ...prev };
        delete copy[tile.id];
        return copy;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '動画フレームの取得に失敗しました');
    } finally {
      setBusyTileId(null);
    }
  };

  const handleRandomizeSingleVideoTile = (tile: CustomTileItem) => {
    const dur = tile.videoDurationMs ?? 1000;
    const randomMs = Math.round(Math.random() * Math.max(0, dur - 20));
    void handleApplyVideoTimeMs(tile, randomMs);
  };

  const handleAddTileFromFile = async (file: File) => {
    if (customTiles.length >= 34 || isExtracting) return;
    setIsExtracting(true);
    setError(null);
    try {
      const sourceKey = getFileKey(file);
      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 10) || (file.type.startsWith('video/') ? '動画' : '画像');
      const nextIndex = customTiles.length + 1;

      if (file.type.startsWith('video/')) {
        const probe = await renderVideoFrameAtMs(file, 0);
        const randMs = Math.round(Math.random() * Math.max(0, probe.durationMs - 20));
        const rendered = await renderVideoFrameAtMs(file, randMs, probe.cropRect);
        const newTile: CustomTileItem = {
          id: customTiles.length,
          name: `${baseName}-${nextIndex}`,
          dataUrl: rendered.dataUrl,
          sourceType: 'video',
          sourceKey,
          cropRect: rendered.cropRect,
          sourceWidth: rendered.width,
          sourceHeight: rendered.height,
          videoTimeMs: rendered.clampedMs,
          videoDurationMs: rendered.durationMs,
        };
        onChangeCustomTiles([...customTiles, newTile]);
        setEditingTileId(newTile.id);
      } else {
        const initialRect = computeCenteredCrop(1, 1);
        const rendered = await renderImageCrop(file, initialRect);
        const centered = computeCenteredCrop(rendered.width, rendered.height);
        const finalCrop = await renderImageCrop(file, centered);
        const newTile: CustomTileItem = {
          id: customTiles.length,
          name: `${baseName}-${nextIndex}`,
          dataUrl: finalCrop.dataUrl,
          sourceType: 'image',
          sourceKey,
          cropRect: finalCrop.cropRect,
          sourceWidth: finalCrop.width,
          sourceHeight: finalCrop.height,
        };
        onChangeCustomTiles([...customTiles, newTile]);
        setEditingTileId(newTile.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '牌の追加に失敗しました');
    } finally {
      setIsExtracting(false);
    }
  };

  const editingTile = editingTileId !== null ? customTiles.find((t) => t.id === editingTileId) ?? null : null;
  const editingFile = editingTile ? fileMap.get(editingTile.sourceKey) ?? null : null;

  const imageCount = files.filter((f) => f.type.startsWith('image/')).length;
  const videoCount = files.filter((f) => f.type.startsWith('video/')).length;

  return (
    <div className="rounded-xl bg-black/28 ring-1 ring-amber-300/35 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-amber-200">
            裏モード · 画像（手動範囲ドラッグ）&amp; 動画（ランダムms＋個別調整）
          </h3>
          <p className="mt-1 text-xs text-emerald-100/70">
            画像はマウスドラッグで表示範囲を調整でき、動画はランダムな時間(ms)で作成後に各牌のmsを手動変更できます。
          </p>
        </div>
        {customTiles.length > 0 && (
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-amber-200/90 tabular-nums">
              登録済み {customTiles.length}種
            </span>
            {onOpenGallery && (
              <button
                type="button"
                onClick={onOpenGallery}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-300/18 hover:bg-amber-300/28 ring-1 ring-amber-300/45 text-[11px] font-semibold text-amber-200 transition-colors whitespace-nowrap"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>一覧を拡大表示</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        className={`relative rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          isDragging
            ? 'border-amber-300 bg-amber-300/12'
            : 'border-white/25 bg-white/[0.03] hover:bg-white/[0.06]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
          aria-label="画像または動画ファイルを選択"
        />
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-2 text-amber-200/90">
            <ImageIcon className="w-4 h-4" />
            <Upload className="w-4 h-4" />
            <Video className="w-4 h-4" />
          </div>
          <p className="text-xs sm:text-sm text-[#F4EFE4]">
            画像・動画をここにドロップ、またはファイルを選択（複数可）
          </p>
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => inputRef.current?.click()}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] disabled:opacity-50 text-[#0e261d] text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-amber-200"
          >
            {isExtracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{isExtracting ? '解析中…' : '画像・動画を選ぶ'}</span>
          </button>
        </div>
      </div>

      {/* Selected Source Summary */}
      {files.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/75 tabular-nums">
            <span>
              読み込み済み: {imageCount > 0 ? `画像 ${imageCount}件` : ''}
              {imageCount > 0 && videoCount > 0 ? ' · ' : ''}
              {videoCount > 0 ? `動画 ${videoCount}件` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isExtracting}
                onClick={handleReExtract}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-45 text-[11px] font-medium text-[#F4EFE4] transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isExtracting ? 'animate-spin' : ''}`} />
                <span>{videoCount > 0 ? '全体ランダム再生成' : '別位置から再抽出'}</span>
              </button>
              <button
                type="button"
                disabled={isExtracting}
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-red-500/25 disabled:opacity-45 text-[11px] font-medium text-emerald-100/80 hover:text-red-100 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>クリア</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {files.map((f, idx) => (
              <span
                key={getFileKey(f)}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-md bg-black/30 ring-1 ring-white/10 text-[11px] text-emerald-50/85 max-w-[260px]"
              >
                <span className="text-amber-200/80 shrink-0">{f.type.startsWith('video/') ? '動' : '画'}</span>
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  disabled={isExtracting || customTiles.length >= 34}
                  onClick={() => void handleAddTileFromFile(f)}
                  className="p-0.5 rounded hover:bg-amber-300/25 text-amber-200/85 disabled:opacity-40 shrink-0"
                  title="このファイルから牌を1種追加して編集"
                  aria-label={`${f.name}から牌を1種追加`}
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveFile(idx)}
                  className="p-0.5 rounded hover:bg-white/15 text-emerald-100/60 hover:text-white shrink-0"
                  aria-label={`${f.name}を削除`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Target Tile Count */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/10">
        <span className="text-xs font-medium text-[#F4EFE4] whitespace-nowrap">自動作成する牌の数</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {COUNT_PRESETS.map((n) => {
            const active = targetCount === n;
            return (
              <button
                key={n}
                type="button"
                disabled={isExtracting}
                onClick={() => handleSelectCount(n)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                  active
                    ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                    : 'bg-white/[0.06] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.12]'
                }`}
              >
                {n}種
              </button>
            );
          })}
          <div className="inline-flex items-center gap-1 ml-1">
            <input
              type="number"
              min={2}
              max={34}
              step={1}
              value={targetCount}
              disabled={isExtracting}
              onChange={(e) => {
                const raw = Math.floor(Number(e.target.value));
                if (Number.isFinite(raw) && raw >= 2) {
                  onChangeTargetCount(Math.min(34, raw));
                }
              }}
              onBlur={(e) => {
                const raw = Math.floor(Number(e.target.value));
                if (Number.isFinite(raw)) handleSelectCount(raw);
              }}
              aria-label="自動作成する牌の任意数"
              className="w-14 px-2 py-1 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
            />
            <span className="text-[11px] text-emerald-100/70">種</span>
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-200 bg-red-950/50 ring-1 ring-red-400/35 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {/* Tile Preview & Manual Per-Tile Controls */}
      {isExtracting ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-amber-200/90">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>画像・動画から牌を生成しています…</span>
        </div>
      ) : customTiles.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/70">
            <span>
              各牌をクリックして表示範囲ドラッグ編集 / 動画は下の数値欄で時間(ms)を直接変更できます
            </span>
            <span className="tabular-nums">{customTiles.length}種</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 max-h-[360px] overflow-y-auto pr-1">
            {customTiles.map((tile) => {
              const isVideoTile = tile.sourceType === 'video';
              const isBusy = busyTileId === tile.id;
              const draftVal = msDrafts[tile.id] ?? String(tile.videoTimeMs ?? 0);

              return (
                <div
                  key={tile.id}
                  className="group relative flex flex-col gap-1.5 rounded-lg bg-white/[0.04] ring-1 ring-white/10 p-2"
                >
                  {/* Delete button */}
                  <button
                    type="button"
                    onClick={() => handleDeleteTile(tile.id)}
                    className="absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                    aria-label={`${tile.name}を削除`}
                  >
                    <X className="w-3 h-3" />
                  </button>

                  {/* Tile Thumbnail (click to open manual drag-crop / frame editor) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (fileMap.has(tile.sourceKey)) {
                        setEditingTileId(tile.id);
                      }
                    }}
                    className="relative mx-auto w-20 sm:w-full max-w-[96px] aspect-[3/4] rounded-[12%] tile-face p-[6%] overflow-hidden cursor-pointer hover:ring-2 hover:ring-amber-300 transition-all focus-visible:outline-2 focus-visible:outline-amber-300"
                    title={isVideoTile ? 'クリックして動画時間・表示範囲を編集' : 'クリックして表示範囲をドラッグ選択'}
                  >
                    <img
                      src={tile.dataUrl}
                      alt={tile.name}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover rounded-[10%] ${isBusy ? 'opacity-40' : ''}`}
                    />
                    {isBusy && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-200" />
                      </div>
                    )}
                    <span
                      className="absolute bottom-1 left-1 px-1 rounded bg-black/70 text-[9px] font-medium text-amber-200 leading-tight"
                      aria-hidden="true"
                    >
                      {isVideoTile ? '動' : '画'}
                    </span>
                  </button>

                  {/* Per-Tile Controls */}
                  {isVideoTile ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={tile.videoDurationMs ?? undefined}
                          step={50}
                          disabled={isBusy}
                          value={draftVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMsDrafts((prev) => ({ ...prev, [tile.id]: val }));
                          }}
                          onBlur={() => {
                            const parsed = Number(draftVal);
                            if (Number.isFinite(parsed) && Math.round(parsed) !== (tile.videoTimeMs ?? 0)) {
                              void handleApplyVideoTimeMs(tile, parsed);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          aria-label={`${tile.name}の動画時間（ミリ秒）`}
                          className="min-w-0 flex-1 px-1.5 py-0.5 rounded bg-black/45 ring-1 ring-white/20 text-[10px] font-mono tabular-nums text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
                        />
                        <span className="text-[9px] text-emerald-100/70 shrink-0">ms</span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRandomizeSingleVideoTile(tile)}
                          className="flex-1 inline-flex items-center justify-center gap-0.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[10px] text-amber-200/90 transition-colors"
                          title="ランダムなmsに変更"
                        >
                          <Dices className="w-2.5 h-2.5" />
                          <span>乱数</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setEditingTileId(tile.id)}
                          className="flex-1 inline-flex items-center justify-center gap-0.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[10px] text-[#F4EFE4] transition-colors"
                          title="スライダーと範囲選択で詳細編集"
                        >
                          <Crop className="w-2.5 h-2.5" />
                          <span>詳細</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingTileId(tile.id)}
                      className="w-full inline-flex items-center justify-center gap-1 py-1 rounded bg-white/[0.07] hover:bg-amber-300/20 hover:text-amber-200 text-[10px] font-medium text-[#F4EFE4] transition-colors"
                    >
                      <Crop className="w-3 h-3" />
                      <span>範囲を編集</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-emerald-100/55">
          まだ牌が作成されていません。画像や動画を選ぶと自動で牌が生成され、画像の表示範囲ドラッグ選択や動画時間(ms)の手動変更ができます。
        </p>
      )}

      {/* Manual Drag-Crop / Video Frame Editor Modal */}
      {editingTile && editingFile && (
        <TileMediaEditorModal
          tile={editingTile}
          file={editingFile}
          onApply={(updated) => {
            onChangeCustomTiles(
              customTiles.map((item) => (item.id === updated.id ? updated : item)),
            );
            setMsDrafts((prev) => {
              const copy = { ...prev };
              delete copy[updated.id];
              return copy;
            });
            setEditingTileId(null);
          }}
          onClose={() => setEditingTileId(null)}
        />
      )}
    </div>
  );
};
