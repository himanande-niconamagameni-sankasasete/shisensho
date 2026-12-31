import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Crop,
  Dices,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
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
  MediaSource,
  computeCenteredCrop,
  createFileSource,
  createUrlSource,
  extractTilesFromSources,
  inferMediaTypeFromUrl,
  renderImageCropFromSource,
  renderVideoFrameAtMsFromSource,
  validateMediaUrl,
} from '../game/mediaExtractor';
import {
  TileRecipeV1,
  buildInitialSourceBinding,
  buildTileRecipe,
  clearRecipeCookie,
  downloadTileRecipeJson,
  loadRecipeFromCookie,
  loadSavedRecipes,
  parseTileRecipe,
  reconstructTilesFromRecipe,
  saveRecipeToCookie,
  saveRecipesToStorage,
} from '../game/tileRecipe';
import { TileMediaEditorModal } from './TileMediaEditorModal';

interface SecretModePanelProps {
  sources: MediaSource[];
  customTiles: CustomTileItem[];
  targetCount: number;
  onChangeTargetCount: (count: number) => void;
  onChangeSources: (sources: MediaSource[]) => void;
  onChangeCustomTiles: (tiles: CustomTileItem[]) => void;
  onOpenGallery?: () => void;
}

const COUNT_PRESETS = [8, 12, 16, 20, 24];

function mergeSources(existing: MediaSource[], incoming: MediaSource[]): MediaSource[] {
  const seen = new Set(existing.map((s) => s.key));
  const next = [...existing];
  for (const src of incoming) {
    if (!seen.has(src.key)) {
      seen.add(src.key);
      next.push(src);
    }
  }
  return next;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export const SecretModePanel: React.FC<SecretModePanelProps> = ({
  sources,
  customTiles,
  targetCount,
  onChangeTargetCount,
  onChangeSources,
  onChangeCustomTiles,
  onOpenGallery,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recipeInputRef = useRef<HTMLInputElement | null>(null);
  const bulkRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const singleRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const singleRestoreSourceIdRef = useRef<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [busyTileId, setBusyTileId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [seedOffset, setSeedOffset] = useState(0);
  const [editingTileId, setEditingTileId] = useState<number | null>(null);
  const [msDrafts, setMsDrafts] = useState<Record<number, string>>({});

  // URL media input
  const [urlInput, setUrlInput] = useState('');
  const [urlMediaType, setUrlMediaType] = useState<'auto' | 'image' | 'video'>('auto');

  // Inline path memo editing for local files
  const [editingPathKey, setEditingPathKey] = useState<string | null>(null);
  const [pathDraft, setPathDraft] = useState('');

  // Recipe save / load state (copyright-safe metadata only — cookies + localStorage + JSON)
  const [recipeTitle, setRecipeTitle] = useState('');
  const [savedRecipes, setSavedRecipes] = useState<TileRecipeV1[]>(loadSavedRecipes);
  const [cookieRecipe, setCookieRecipe] = useState<TileRecipeV1 | null>(loadRecipeFromCookie);
  const [pendingRecipe, setPendingRecipe] = useState<TileRecipeV1 | null>(null);
  const [pendingBindings, setPendingBindings] = useState<Map<string, MediaSource>>(new Map());
  const [restoreErrors, setRestoreErrors] = useState<Map<string, string>>(new Map());
  const [isRestoring, setIsRestoring] = useState(false);

  // Auto-save latest tile design recipe to cookie whenever customTiles changes (ZERO image data)
  useEffect(() => {
    if (customTiles.length === 0) return;
    const timer = window.setTimeout(() => {
      const recipe = buildTileRecipe(sources, customTiles, recipeTitle || '前回の牌デザイン');
      const res = saveRecipeToCookie(recipe);
      if (res.saved) {
        setCookieRecipe(recipe);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [customTiles, sources, recipeTitle]);

  const sourceMap = useMemo(() => {
    const map = new Map<string, MediaSource>();
    for (const s of sources) map.set(s.key, s);
    return map;
  }, [sources]);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  const runExtraction = useCallback(
    async (nextSources: MediaSource[], count: number, nextSeed: number) => {
      if (nextSources.length === 0) {
        onChangeCustomTiles([]);
        return;
      }
      setIsExtracting(true);
      setError(null);
      setMsDrafts({});
      try {
        const result = await extractTilesFromSources(nextSources, count, nextSeed);
        if (result.errors.length > 0) {
          setError(result.errors.join(' / '));
        } else if (result.tiles.length < 2) {
          setError('有効な領域を2種類以上認識できませんでした。別の画像や動画をお試しください。');
        }
        onChangeCustomTiles(result.tiles);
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
      const nextSources = mergeSources(
        sources,
        valid.map((f) => createFileSource(f)),
      );
      onChangeSources(nextSources);
      setSeedOffset(0);
      void runExtraction(nextSources, targetCount, 0);
    },
    [sources, onChangeSources, runExtraction, targetCount],
  );

  const handleAddUrlSource = async () => {
    const checked = validateMediaUrl(urlInput);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    const resolvedType =
      urlMediaType === 'auto' ? inferMediaTypeFromUrl(checked.url) : urlMediaType;
    const newSource = createUrlSource(checked.url, resolvedType);
    const nextSources = mergeSources(sources, [newSource]);
    onChangeSources(nextSources);
    setUrlInput('');
    setError(null);
    setSeedOffset(0);
    await runExtraction(nextSources, targetCount, 0);
  };

  const handleReExtract = () => {
    if (sources.length === 0 || isExtracting) return;
    const nextSeed = seedOffset + 1;
    setSeedOffset(nextSeed);
    void runExtraction(sources, targetCount, nextSeed);
  };

  const handleSelectCount = (nextCount: number) => {
    const clamped = Math.max(2, Math.min(34, Math.floor(nextCount)));
    onChangeTargetCount(clamped);
    if (sources.length > 0 && !isExtracting) {
      void runExtraction(sources, clamped, seedOffset);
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

  const handleRemoveSource = (index: number) => {
    const nextSources = sources.filter((_, i) => i !== index);
    onChangeSources(nextSources);
    setMsDrafts({});
    setEditingTileId(null);
    if (nextSources.length === 0) {
      onChangeCustomTiles([]);
      setError(null);
    } else {
      void runExtraction(nextSources, targetCount, seedOffset);
    }
  };

  const handleSavePathEdit = (sourceKey: string) => {
    const trimmed = pathDraft.trim();
    const nextSources = sources.map((s) =>
      s.key === sourceKey && s.kind === 'file' ? { ...s, path: trimmed || s.file.name } : s,
    );
    onChangeSources(nextSources);
    onChangeCustomTiles(
      customTiles.map((t) =>
        t.sourceKey === sourceKey && t.sourceKind === 'file'
          ? { ...t, sourcePath: trimmed || t.sourceFileName || t.sourcePath }
          : t,
      ),
    );
    setEditingPathKey(null);
    setPathDraft('');
  };

  const handleClearAll = () => {
    onChangeSources([]);
    onChangeCustomTiles([]);
    setSeedOffset(0);
    setError(null);
    setStatusNotice(null);
    setMsDrafts({});
    setEditingTileId(null);
    setPendingRecipe(null);
    setPendingBindings(new Map());
    setRestoreErrors(new Map());
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleApplyVideoTimeMs = async (tile: CustomTileItem, rawMs: number) => {
    const src = sourceMap.get(tile.sourceKey);
    if (!src || tile.sourceType !== 'video') return;
    const maxMs = tile.videoDurationMs ?? 0;
    const clampedMs = Math.max(0, maxMs > 0 ? Math.min(maxMs, Math.round(rawMs)) : Math.round(rawMs));

    setBusyTileId(tile.id);
    setError(null);
    try {
      const rendered = await renderVideoFrameAtMsFromSource(src, clampedMs, tile.cropRect);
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

  const handleAddTileFromSource = async (src: MediaSource) => {
    if (customTiles.length >= 34 || isExtracting) return;
    setIsExtracting(true);
    setError(null);
    try {
      const baseName =
        src.name.replace(/\.[^.]+$/, '').slice(0, 10) || (src.mediaType === 'video' ? '動画' : '画像');
      const nextIndex = customTiles.length + 1;
      const commonMeta =
        src.kind === 'url'
          ? {
              sourceKey: src.key,
              sourceKind: 'url' as const,
              sourcePath: src.url,
              sourceUrl: src.url,
            }
          : {
              sourceKey: src.key,
              sourceKind: 'file' as const,
              sourcePath: src.path,
              sourceFileName: src.file.name,
              sourceFileSize: src.size,
              sourceFileLastModified: src.lastModified,
            };

      if (src.mediaType === 'video') {
        const probe = await renderVideoFrameAtMsFromSource(src, 0);
        const randMs = Math.round(Math.random() * Math.max(0, probe.durationMs - 20));
        const rendered = await renderVideoFrameAtMsFromSource(src, randMs, probe.cropRect);
        const newTile: CustomTileItem = {
          id: customTiles.length,
          name: `${baseName}-${nextIndex}`,
          dataUrl: rendered.dataUrl,
          sourceType: 'video',
          ...commonMeta,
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
        const rendered = await renderImageCropFromSource(src, initialRect);
        const centered = computeCenteredCrop(rendered.width, rendered.height);
        const finalCrop = await renderImageCropFromSource(src, centered);
        const newTile: CustomTileItem = {
          id: customTiles.length,
          name: `${baseName}-${nextIndex}`,
          dataUrl: finalCrop.dataUrl,
          sourceType: 'image',
          ...commonMeta,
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

  // --- Copyright-safe Recipe Save / Export / Import / Reconstruct ---
  const handleExportRecipeJson = () => {
    if (customTiles.length === 0) return;
    const recipe = buildTileRecipe(sources, customTiles, recipeTitle);
    const cookieRes = saveRecipeToCookie(recipe);
    if (cookieRes.saved) setCookieRecipe(recipe);
    downloadTileRecipeJson(recipe);
    setStatusNotice(
      `レシピJSONを保存${cookieRes.saved ? '＆クッキーに記録' : ''}しました（パス/URL・範囲・動画msのみ / 画像データなし・${recipe.tiles.length}種）`,
    );
  };

  const handleSaveRecipeToBrowser = () => {
    if (customTiles.length === 0) return;
    const recipe = buildTileRecipe(sources, customTiles, recipeTitle);
    const next = [recipe, ...savedRecipes].slice(0, 20);
    setSavedRecipes(next);
    saveRecipesToStorage(next);
    const cookieRes = saveRecipeToCookie(recipe);
    if (cookieRes.saved) setCookieRecipe(recipe);
    setRecipeTitle('');
    setStatusNotice(
      cookieRes.saved
        ? `レシピ「${recipe.title}」をクッキー（${cookieRes.bytes}B）とブラウザに記録しました（画像データなし）`
        : `レシピ「${recipe.title}」をブラウザに記録しました（サイズ超過のためクッキーは省略・画像データなし）`,
    );
  };

  const handleDeleteCookieRecipe = () => {
    clearRecipeCookie();
    setCookieRecipe(null);
    setStatusNotice('クッキーに記録されていた牌レシピを削除しました');
  };

  const handleDeleteSavedRecipe = (idx: number) => {
    const next = savedRecipes.filter((_, i) => i !== idx);
    setSavedRecipes(next);
    saveRecipesToStorage(next);
  };

  const executeReconstruction = useCallback(
    async (recipe: TileRecipeV1, bindings: Map<string, MediaSource>) => {
      setIsRestoring(true);
      setError(null);
      setRestoreErrors(new Map());
      try {
        const result = await reconstructTilesFromRecipe(recipe, bindings);
        const errMap = new Map<string, string>();
        for (const e of result.errors) {
          errMap.set(e.sourceId, e.message);
        }
        setRestoreErrors(errMap);

        if (result.usedSources.length > 0) {
          onChangeSources(mergeSources(sources, result.usedSources));
        }
        if (result.tiles.length > 0) {
          onChangeCustomTiles(result.tiles);
          onChangeTargetCount(Math.max(2, Math.min(34, result.tiles.length)));
        }

        if (result.missingSourceIds.length === 0 && result.errors.length === 0) {
          setPendingRecipe(null);
          setPendingBindings(new Map());
          setStatusNotice(`「${recipe.title}」から ${result.tiles.length}種の牌デザインを元通りに再現しました`);
        } else if (result.tiles.length > 0) {
          setStatusNotice(
            `${result.tiles.length} / ${recipe.tiles.length}種を再現しました（未対応のソースを下で指定できます）`,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'レシピからの復元に失敗しました');
      } finally {
        setIsRestoring(false);
      }
    },
    [onChangeCustomTiles, onChangeSources, onChangeTargetCount, sources],
  );

  const activateRecipe = useCallback(
    (recipe: TileRecipeV1) => {
      const bindings = buildInitialSourceBinding(recipe, sources);
      setPendingRecipe(recipe);
      setPendingBindings(bindings);
      setRestoreErrors(new Map());
      setError(null);

      // Immediately attempt reconstruction if all sources (e.g. URLs or already-loaded files) are ready
      const allReady = recipe.sources.every((s) => bindings.has(s.id));
      if (allReady) {
        void executeReconstruction(recipe, bindings);
      } else if (bindings.size > 0) {
        // Still try loading ready URL sources immediately so user sees which ones succeeded vs need files
        void executeReconstruction(recipe, bindings);
      }
    },
    [executeReconstruction, sources],
  );

  const handleImportRecipeFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseTileRecipe(text);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      activateRecipe(parsed.recipe);
    } catch {
      setError('レシピJSONファイルの読み込みに失敗しました。');
    }
  };

  const handleBulkBindFiles = (fileList: FileList | null) => {
    if (!pendingRecipe || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/'),
    );
    if (files.length === 0) return;

    const nextBindings = new Map(pendingBindings);
    for (const rs of pendingRecipe.sources) {
      if (nextBindings.has(rs.id)) continue;
      const targetName = (rs.fileName || rs.name).toLowerCase();
      let matched = files.find(
        (f) => f.name.toLowerCase() === targetName && (rs.fileSize === undefined || f.size === rs.fileSize),
      );
      if (!matched) {
        matched = files.find((f) => f.name.toLowerCase() === targetName);
      }
      if (matched) {
        nextBindings.set(rs.id, createFileSource(matched, rs.path));
      }
    }
    setPendingBindings(nextBindings);
    const allReady = pendingRecipe.sources.every((s) => nextBindings.has(s.id));
    if (allReady) {
      void executeReconstruction(pendingRecipe, nextBindings);
    }
  };

  const handleSingleBindFile = (sourceId: string, file: File | null) => {
    if (!pendingRecipe || !file) return;
    const recipeSrc = pendingRecipe.sources.find((s) => s.id === sourceId);
    const nextBindings = new Map(pendingBindings);
    nextBindings.set(sourceId, createFileSource(file, recipeSrc?.path));
    setPendingBindings(nextBindings);
    setRestoreErrors((prev) => {
      const next = new Map(prev);
      next.delete(sourceId);
      return next;
    });
    const allReady = pendingRecipe.sources.every((s) => nextBindings.has(s.id));
    if (allReady) {
      void executeReconstruction(pendingRecipe, nextBindings);
    }
  };

  const editingTile =
    editingTileId !== null ? customTiles.find((t) => t.id === editingTileId) ?? null : null;
  const editingSource = editingTile ? sourceMap.get(editingTile.sourceKey) ?? null : null;

  const imageCount = sources.filter((s) => s.mediaType === 'image').length;
  const videoCount = sources.filter((s) => s.mediaType === 'video').length;
  const urlCount = sources.filter((s) => s.kind === 'url').length;

  return (
    <div className="rounded-xl bg-black/28 ring-1 ring-amber-300/35 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-amber-200">
            裏モード · 画像（手動範囲ドラッグ）&amp; 動画（ランダムms＋個別調整）
          </h3>
          <p className="mt-1 text-xs text-emerald-100/70">
            画像・動画はファイルまたはURLから読み込め、パス/URL・切り抜き範囲・動画msのみを保存して再現できます（画像データ自体は保存しません）。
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

      {/* Drop Zone (Local Files) */}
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
        className={`relative rounded-xl border border-dashed px-4 py-4 text-center transition-colors ${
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
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2 text-amber-200/90">
            <ImageIcon className="w-4 h-4" />
            <Upload className="w-4 h-4" />
            <Video className="w-4 h-4" />
          </div>
          <p className="text-xs sm:text-sm text-[#F4EFE4]">
            画像・動画をドロップ、またはファイルを選択（複数可）
          </p>
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => inputRef.current?.click()}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] disabled:opacity-50 text-[#0e261d] text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-amber-200"
          >
            {isExtracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{isExtracting ? '解析中…' : '画像・動画を選ぶ'}</span>
          </button>
        </div>
      </div>

      {/* Add Media by URL */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[0.03] ring-1 ring-white/10 p-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs text-amber-200/90 shrink-0">
          <Link2 className="w-3.5 h-3.5" />
          <span>URLで追加</span>
        </div>
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAddUrlSource();
            }
          }}
          placeholder="https://example.com/photo.jpg または video.mp4"
          aria-label="画像または動画のURL"
          className="min-w-[200px] flex-1 px-2.5 py-1.5 rounded-md bg-black/40 ring-1 ring-white/15 text-xs text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
        />
        <select
          value={urlMediaType}
          onChange={(e) => setUrlMediaType(e.target.value as 'auto' | 'image' | 'video')}
          aria-label="URLメディア種別"
          className="px-2 py-1.5 rounded-md bg-black/40 ring-1 ring-white/15 text-xs text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
        >
          <option value="auto">自動判別</option>
          <option value="image">画像</option>
          <option value="video">動画</option>
        </select>
        <button
          type="button"
          disabled={isExtracting || !urlInput.trim()}
          onClick={() => void handleAddUrlSource()}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white/[0.1] hover:bg-white/[0.18] disabled:opacity-40 text-xs font-semibold text-[#F4EFE4] transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>読込</span>
        </button>
      </div>

      {/* Selected Source Summary + Recorded Path/URL */}
      {sources.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/75 tabular-nums">
            <span>
              ソース: {imageCount > 0 ? `画像 ${imageCount}件` : ''}
              {imageCount > 0 && videoCount > 0 ? ' · ' : ''}
              {videoCount > 0 ? `動画 ${videoCount}件` : ''}
              {urlCount > 0 ? `（うちURL ${urlCount}件）` : ''}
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

          <div className="space-y-1.5">
            {sources.map((s, idx) => (
              <div
                key={s.key}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 ring-1 ring-white/10 text-[11px] text-emerald-50/85"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="px-1.5 py-0.5 rounded bg-amber-300/15 text-amber-200 font-semibold shrink-0">
                    {s.kind === 'url' ? 'URL' : s.mediaType === 'video' ? '動' : '画'}
                  </span>
                  {editingPathKey === s.key ? (
                    <div className="flex items-center gap-1 flex-1 min-w-0">
                      <input
                        type="text"
                        value={pathDraft}
                        onChange={(e) => setPathDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSavePathEdit(s.key);
                          if (e.key === 'Escape') setEditingPathKey(null);
                        }}
                        placeholder="例: C:\Photos\trip.jpg"
                        aria-label="記録パスを編集"
                        className="flex-1 min-w-0 px-2 py-0.5 rounded bg-black/50 ring-1 ring-amber-300/60 text-[11px] text-[#F4EFE4] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSavePathEdit(s.key)}
                        className="px-2 py-0.5 rounded bg-amber-300 text-[#10261d] font-semibold shrink-0"
                      >
                        決定
                      </button>
                    </div>
                  ) : (
                    <span className="truncate font-mono text-[11px] text-emerald-100/80" title={s.path}>
                      {s.path}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {s.kind === 'file' && editingPathKey !== s.key && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPathKey(s.key);
                        setPathDraft(s.path);
                      }}
                      className="p-1 rounded hover:bg-white/15 text-emerald-100/65 hover:text-amber-200"
                      title="レシピに記録するフォルダパスをメモ編集"
                      aria-label={`${s.name}の記録パスを編集`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExtracting || customTiles.length >= 34}
                    onClick={() => void handleAddTileFromSource(s)}
                    className="p-1 rounded hover:bg-amber-300/25 text-amber-200/85 disabled:opacity-40"
                    title="このソースから牌を1種追加して編集"
                    aria-label={`${s.name}から牌を1種追加`}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSource(idx)}
                    className="p-1 rounded hover:bg-white/15 text-emerald-100/60 hover:text-white"
                    aria-label={`${s.name}を削除`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Copyright-Safe Recipe Save / Restore Section */}
      <div className="rounded-lg bg-black/28 ring-1 ring-white/12 p-3 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-200">
            <FileJson className="w-3.5 h-3.5" />
            <span>牌デザインのレシピ保存・再現（画像データは保存しません）</span>
          </div>
          <span className="text-[11px] text-emerald-100/55">
            パス/URL・切り抜き範囲・動画msのみ記録
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={recipeTitle}
            onChange={(e) => setRecipeTitle(e.target.value)}
            placeholder="レシピ名（任意）"
            aria-label="保存するレシピ名"
            className="min-w-[140px] flex-1 px-2.5 py-1.5 rounded-md bg-black/40 ring-1 ring-white/15 text-xs text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
          />
          <button
            type="button"
            disabled={customTiles.length === 0}
            onClick={handleSaveRecipeToBrowser}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-40 text-xs font-medium text-[#F4EFE4] transition-colors whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>記録を保存</span>
          </button>
          <button
            type="button"
            disabled={customTiles.length === 0}
            onClick={handleExportRecipeJson}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-40 text-xs font-medium text-[#F4EFE4] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON保存</span>
          </button>
          <button
            type="button"
            onClick={() => recipeInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#d9a441]/22 hover:bg-[#d9a441]/35 ring-1 ring-amber-300/45 text-xs font-semibold text-amber-200 transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>JSON読込</span>
          </button>
          <input
            ref={recipeInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              void handleImportRecipeFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
            className="sr-only"
            aria-label="レシピJSONファイルを選択"
          />
        </div>

        {/* Saved Cookie Recipe Quick-Restore Banner */}
        {cookieRecipe && (
          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0 text-emerald-100/85">
              <span className="px-1.5 py-0.5 rounded bg-amber-300/20 text-amber-200 font-semibold shrink-0">
                クッキー記録
              </span>
              <span className="truncate" title={cookieRecipe.title}>
                {cookieRecipe.title}（{cookieRecipe.sources.length}ソース / {cookieRecipe.tiles.length}種）
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => activateRecipe(cookieRecipe)}
                className="px-2.5 py-1 rounded bg-[#d9a441]/25 hover:bg-[#d9a441]/40 ring-1 ring-amber-300/45 text-amber-200 font-semibold transition-colors whitespace-nowrap"
              >
                クッキーから再現
              </button>
              <button
                type="button"
                onClick={handleDeleteCookieRecipe}
                className="p-1 rounded hover:bg-red-500/30 text-emerald-100/55 hover:text-red-100 transition-colors"
                aria-label="クッキー記録を削除"
                title="クッキー記録を削除"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Saved Recipes List (localStorage — metadata only) */}
        {savedRecipes.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="text-[11px] text-emerald-100/65">
              ブラウザに記録済みのレシピ（{savedRecipes.length}件）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {savedRecipes.map((rec, idx) => (
                <div
                  key={`${rec.createdAt}-${idx}`}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-md bg-white/[0.05] ring-1 ring-white/10 text-[11px] text-emerald-50/90"
                >
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={() => activateRecipe(rec)}
                    className="hover:text-amber-200 transition-colors truncate max-w-[200px]"
                    title={`${rec.title}（${rec.sources.length}ソース / ${rec.tiles.length}種）を読み込んで再現`}
                  >
                    {rec.title}（{rec.tiles.length}種）
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSavedRecipe(idx)}
                    className="p-0.5 rounded hover:bg-red-500/30 text-emerald-100/50 hover:text-red-100"
                    aria-label={`${rec.title}を削除`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending Recipe Restoration Drawer */}
        {pendingRecipe && (
          <div className="mt-2 rounded-lg bg-[#0d2f23]/90 ring-1 ring-amber-300/40 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-200">
                再現中: {pendingRecipe.title}（{pendingRecipe.tiles.length}種）
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingRecipe(null);
                  setPendingBindings(new Map());
                  setRestoreErrors(new Map());
                }}
                className="p-1 rounded hover:bg-white/10 text-emerald-100/70"
                aria-label="再現パネルを閉じる"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[11px] text-emerald-100/70 leading-relaxed">
              URLソースは自動で取得します。ローカルファイルはセキュリティ仕様上、一度ファイルを選択すると記録済みの切り抜き範囲・動画時間(ms)で元通りに再現されます。
            </p>

            <div className="space-y-1.5">
              {pendingRecipe.sources.map((rs) => {
                const bound = pendingBindings.get(rs.id);
                const srcErr = restoreErrors.get(rs.id);
                const tileCountForSrc = pendingRecipe.tiles.filter((t) => t.sourceId === rs.id).length;
                return (
                  <div
                    key={rs.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-black/35 ring-1 ring-white/10 px-2.5 py-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-amber-200 font-semibold shrink-0">
                          {rs.kind === 'url' ? 'URL' : rs.mediaType === 'video' ? '動画' : '画像'}
                        </span>
                        <span className="font-mono text-[#F4EFE4] truncate" title={rs.path}>
                          {rs.path || rs.name}
                        </span>
                        <span className="text-emerald-100/55 shrink-0 tabular-nums">
                          （{tileCountForSrc}種{rs.fileSize ? ` · ${formatBytes(rs.fileSize)}` : ''}）
                        </span>
                      </div>
                      {srcErr && <div className="text-[10px] text-red-200">{srcErr}</div>}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {bound && !srcErr ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>準備OK</span>
                        </span>
                      ) : (
                        <span className="text-amber-200/85">未指定</span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          singleRestoreSourceIdRef.current = rs.id;
                          singleRestoreInputRef.current?.click();
                        }}
                        className="px-2 py-1 rounded bg-white/[0.1] hover:bg-white/[0.2] text-[#F4EFE4] font-medium transition-colors"
                      >
                        {rs.kind === 'url' ? 'ファイルで代替' : 'ファイル選択'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <input
              ref={singleRestoreInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={(e) => {
                const sid = singleRestoreSourceIdRef.current;
                if (sid) handleSingleBindFile(sid, e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
              className="sr-only"
            />
            <input
              ref={bulkRestoreInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={(e) => {
                handleBulkBindFiles(e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => bulkRestoreInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.16] text-xs text-[#F4EFE4] transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>ファイルをまとめて選択</span>
              </button>
              <button
                type="button"
                disabled={isRestoring || pendingBindings.size === 0}
                onClick={() => void executeReconstruction(pendingRecipe, pendingBindings)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#d9a441] hover:bg-[#e5b34f] disabled:opacity-45 text-[#0e261d] text-xs font-bold transition-colors"
              >
                {isRestoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>{isRestoring ? '再現中…' : '元通りに再現する'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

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

      {statusNotice && (
        <p role="status" className="text-xs text-emerald-200 bg-emerald-950/60 ring-1 ring-emerald-400/35 rounded-lg px-3 py-2">
          {statusNotice}
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-200 bg-red-950/50 ring-1 ring-red-400/35 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {/* Tile Preview & Manual Per-Tile Controls */}
      {isExtracting || isRestoring ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-amber-200/90">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{isRestoring ? 'レシピから牌デザインを再現しています…' : '画像・動画から牌を生成しています…'}</span>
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
                  <button
                    type="button"
                    onClick={() => handleDeleteTile(tile.id)}
                    className="absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                    aria-label={`${tile.name}を削除`}
                  >
                    <X className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (sourceMap.has(tile.sourceKey)) {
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
          まだ牌が作成されていません。画像や動画をファイルまたはURLから読み込むか、保存済みのレシピJSONを読み込んで再現できます。
        </p>
      )}

      {/* Manual Drag-Crop / Video Frame Editor Modal */}
      {editingTile && editingSource && (
        <TileMediaEditorModal
          tile={editingTile}
          source={editingSource}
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
