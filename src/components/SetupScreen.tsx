import React, { useMemo, useRef, useState } from 'react';
import { HelpCircle, Layers, Play, Sparkles, Trophy, X, ZoomIn } from 'lucide-react';
import {
  BoardMode,
  DIFFICULTIES,
  DifficultyId,
  GameSettings,
  formatTime,
  getDifficultyConfig,
} from '../game/engine';
import {
  LayoutType,
  PyramidStackingMode,
  buildLayoutMask,
  formatLayoutLabel,
} from '../game/layouts';
import type { DifficultyStatsMap } from '../game/cookies';
import { CustomTileItem, MediaSource } from '../game/mediaExtractor';
import { SecretModePanel } from './SecretModePanel';
import { TileGalleryModal } from './TileGalleryModal';

export interface BestRecord {
  highScore: number;
  bestTimeSec?: number;
  bestPairs: number;
  helpUsed: number;
  playCount?: number;
  date: string;
}

export function getRecordKey(
  difficulty: DifficultyId,
  boardMode: BoardMode,
  layoutType: LayoutType = 'standard',
  secretMode = false,
  pyramidStacking: PyramidStackingMode = 'imozumi',
): string {
  const stackSuffix =
    layoutType === 'pyramid' || layoutType === 'clusters_pyramid' ? `_${pyramidStacking}` : '';
  return `${difficulty}_${boardMode}_${layoutType}${stackSuffix}${secretMode ? '_secret' : ''}`;
}

interface SetupScreenProps {
  settings: GameSettings;
  bestRecords: Record<string, BestRecord>;
  difficultyStats: DifficultyStatsMap;
  secretSources: MediaSource[];
  customTiles: CustomTileItem[];
  secretTargetCount: number;
  onChangeSecretTargetCount: (count: number) => void;
  onChangeSecretSources: (sources: MediaSource[]) => void;
  onChangeCustomTiles: (tiles: CustomTileItem[]) => void;
  onChangeSettings: (next: GameSettings) => void;
  onOpenScoreboard: () => void;
  onStart: () => void;
}

const BOARD_MODES: { id: BoardMode; label: string; desc: string; note: string }[] = [
  {
    id: 'solvable',
    label: 'クリア保証',
    desc: '必ず最後まで全取りできる盤面を生成します',
    note: '標準ボーナス ×1.0',
  },
  {
    id: 'deadlock',
    label: '手詰まり有り',
    desc: '完全ランダム配置。手詰まりのスリルと最大取得数を競います',
    note: '難易度ボーナス ×1.2 · 最大ルート再生付き',
  },
];

const LAYOUT_OPTIONS: { id: LayoutType; label: string; desc: string }[] = [
  { id: 'standard', label: '通常フラット', desc: '標準の長方形グリッド' },
  { id: 'clusters', label: 'いくつかの塊', desc: '通路で区切られた複数の島に配置' },
  { id: 'pyramid', label: 'ピラミッド積み上げ', desc: '段ごとに上層から崩していく立体配置' },
  { id: 'clusters_pyramid', label: '塊 × ピラミッド', desc: '複数の島をそれぞれ段積みで配置' },
];

const CLUSTER_COUNTS: (2 | 3 | 4)[] = [2, 3, 4];
const PYRAMID_LAYERS: (2 | 3 | 4 | 5)[] = [2, 3, 4, 5];
const STACKING_OPTIONS: { id: PyramidStackingMode; label: string; desc: string }[] = [
  { id: 'imozumi', label: '芋積み上げ', desc: '上下の牌を同じ列に真っ直ぐ揃えて積む' },
  { id: 'umazumi', label: '馬積み上げ', desc: '半マスずつずらし、継ぎ目をまたいで組む' },
];

const TIME_PRESETS: { label: string; value: number | null }[] = [
  { label: '無制限', value: null },
  { label: '15分', value: 900 },
  { label: '10分', value: 600 },
  { label: '5分', value: 300 },
  { label: '3分', value: 180 },
  { label: '90秒', value: 90 },
];

const MOVE_TIME_PRESETS: { label: string; value: number | null }[] = [
  { label: 'なし', value: null },
  { label: '30秒', value: 30 },
  { label: '20秒', value: 20 },
  { label: '15秒', value: 15 },
  { label: '10秒', value: 10 },
  { label: '5秒', value: 5 },
];

const HELP_LIMIT_PRESETS: { label: string; value: number | null }[] = [
  { label: '無制限', value: null },
  { label: '10回', value: 10 },
  { label: '5回', value: 5 },
  { label: '3回', value: 3 },
  { label: '1回', value: 1 },
  { label: 'なし', value: 0 },
];

const COOLDOWN_PRESETS: { label: string; value: number }[] = [
  { label: '0秒', value: 0 },
  { label: '3秒', value: 3 },
  { label: '5秒', value: 5 },
  { label: '10秒', value: 10 },
  { label: '15秒', value: 15 },
  { label: '30秒', value: 30 },
];

const MISTAKE_COOLDOWN_PRESETS: { label: string; value: number }[] = [
  { label: '0秒', value: 0 },
  { label: '0.5秒', value: 0.5 },
  { label: '1秒', value: 1 },
  { label: '2秒', value: 2 },
  { label: '3秒', value: 3 },
  { label: '5秒', value: 5 },
];

const MISTAKE_LIMIT_PRESETS: { label: string; value: number | null }[] = [
  { label: '無制限', value: null },
  { label: '10回', value: 10 },
  { label: '5回', value: 5 },
  { label: '3回', value: 3 },
  { label: '1回', value: 1 },
];

export const SetupScreen: React.FC<SetupScreenProps> = ({
  settings,
  bestRecords,
  difficultyStats,
  secretSources,
  customTiles,
  secretTargetCount,
  onChangeSecretTargetCount,
  onChangeSecretSources,
  onChangeCustomTiles,
  onChangeSettings,
  onOpenScoreboard,
  onStart,
}) => {
  const [showRules, setShowRules] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryOrigin, setGalleryOrigin] = useState<'standard' | 'secret'>('standard');
  const [galleryReturnAnchor, setGalleryReturnAnchor] = useState<'layout' | 'secret'>('layout');
  const titleTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const secretSectionRef = useRef<HTMLDivElement | null>(null);
  const layoutSectionRef = useRef<HTMLElement | null>(null);

  const currentDiff = getDifficultyConfig(settings.difficulty);
  const layoutConfig = {
    type: settings.layoutType,
    clusterCount: settings.clusterCount,
    pyramidLayers: settings.pyramidLayers,
    pyramidStacking: settings.pyramidStacking,
  };
  const layoutPreview = useMemo(
    () => buildLayoutMask(currentDiff.rows, currentDiff.cols, layoutConfig),
    [
      currentDiff.rows,
      currentDiff.cols,
      settings.layoutType,
      settings.clusterCount,
      settings.pyramidLayers,
      settings.pyramidStacking,
    ],
  );
  const layoutLabel = formatLayoutLabel(layoutConfig);

  const currentRecord =
    bestRecords[
      getRecordKey(
        settings.difficulty,
        settings.boardMode,
        settings.layoutType,
        settings.secretMode,
        settings.pyramidStacking,
      )
    ];

  const canStart = !settings.secretMode || customTiles.length >= 2;

  const toggleSecretMode = () => {
    const next = !settings.secretMode;
    onChangeSettings({
      ...settings,
      secretMode: next,
      showTileStrip: next ? true : settings.showTileStrip,
    });
  };

  const handleTitleClick = () => {
    const now = Date.now();
    const prev = titleTapRef.current;
    const count = now - prev.lastAt < 900 ? prev.count + 1 : 1;
    titleTapRef.current = { count, lastAt: now };
    if (count >= 3) {
      titleTapRef.current = { count: 0, lastAt: 0 };
      toggleSecretMode();
    }
  };

  const handleSelectDifficulty = (id: DifficultyId) => {
    const cfg = getDifficultyConfig(id);
    onChangeSettings({
      ...settings,
      difficulty: id,
      timeLimitSec: cfg.defaultTimeSec,
      helpLimit: cfg.defaultHelpLimit,
      helpCooldownSec: cfg.defaultHelpCooldownSec,
    });
  };

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 py-8 sm:py-10 flex flex-col justify-center min-h-[calc(100vh-56px)]">
      {/* Title Block */}
      <div className="text-center mb-7 sm:mb-9">
        <button
          type="button"
          onClick={handleTitleClick}
          className="cursor-default select-none focus:outline-none"
          aria-label="四川省"
        >
          <h1
            className="text-5xl sm:text-6xl font-bold tracking-[0.22em] text-[#F7F1E3] pl-[0.22em]"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            四川省
          </h1>
        </button>
        <p className="mt-3 text-sm sm:text-[15px] text-emerald-100/75 tracking-wide">
          同じ牌を2回以内の曲がりで結んで取り除く、本格二角取りパズル
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-amber-200/80 tabular-nums">
          {settings.secretMode && (
            <>
              <span className="text-amber-300 font-semibold">裏モード</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{currentDiff.label}</span>
          <span aria-hidden="true">·</span>
          <span>{layoutLabel}</span>
          <span aria-hidden="true">·</span>
          <span>
            {layoutPreview.totalCells}枚（{layoutPreview.totalCells / 2}ペア）
          </span>
          <span aria-hidden="true">·</span>
          <span>{settings.boardMode === 'deadlock' ? '手詰まり有り' : 'クリア保証'}</span>
          {(() => {
            const ds = difficultyStats[settings.difficulty];
            if (ds.playCount === 0 && !currentRecord) return null;
            return (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  最高 {Math.max(ds.highScore, currentRecord?.highScore ?? 0).toLocaleString()}点
                </span>
                <span aria-hidden="true">·</span>
                <span>プレー {ds.playCount}回</span>
                {(currentRecord?.bestTimeSec ?? ds.bestTimeSec) !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>最速 {formatTime((currentRecord?.bestTimeSec ?? ds.bestTimeSec)!)}</span>
                  </>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Main Setup Surface */}
      <div className="rounded-2xl bg-[#0a271d]/88 ring-1 ring-white/12 shadow-2xl backdrop-blur-sm p-6 sm:p-8 space-y-6">
        {/* Secret Mode Panel (when toggled ON) */}
        {settings.secretMode && (
          <div ref={secretSectionRef} className="space-y-6">
            <SecretModePanel
              sources={secretSources}
              customTiles={customTiles}
              targetCount={secretTargetCount}
              onChangeTargetCount={onChangeSecretTargetCount}
              onChangeSources={onChangeSecretSources}
              onChangeCustomTiles={onChangeCustomTiles}
              onOpenGallery={() => {
                setGalleryOrigin('secret');
                setGalleryReturnAnchor('secret');
                setGalleryOpen(true);
              }}
            />
            <div className="h-px bg-white/10" />
          </div>
        )}

        {/* Board Mode */}
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#F4EFE4]">盤面モード</h2>
            <span className="text-xs text-emerald-100/60">終了後に正解・最大ルートを確認可能</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {BOARD_MODES.map((m) => {
              const active = settings.boardMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, boardMode: m.id })}
                  className={`flex flex-col items-start p-3.5 rounded-xl text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    active
                      ? 'bg-[#e5b346]/18 ring-1 ring-[#e5b346] text-[#fff6e0]'
                      : 'bg-white/[0.04] ring-1 ring-white/10 text-emerald-50/85 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="w-full flex items-baseline justify-between gap-2">
                    <span className="text-base font-bold">{m.label}</span>
                    <span className="text-[11px] text-amber-200/85 whitespace-nowrap">{m.note}</span>
                  </div>
                  <span className="mt-1 text-xs text-emerald-100/70 leading-relaxed">{m.desc}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/10" />

        {/* Board Arrangement / Layout */}
        <section ref={layoutSectionRef} className="space-y-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-amber-200/85" />
              <h2 className="text-sm font-semibold text-[#F4EFE4]">牌の並べ方</h2>
            </div>
            <span className="text-xs text-amber-200/90 tabular-nums">
              {layoutPreview.label} · {layoutPreview.totalCells}枚（{layoutPreview.totalCells / 2}ペア）
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {LAYOUT_OPTIONS.map((opt) => {
              const active = settings.layoutType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, layoutType: opt.id })}
                  className={`flex flex-col items-start p-3 rounded-xl text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    active
                      ? 'bg-[#e5b346]/18 ring-1 ring-[#e5b346] text-[#fff6e0]'
                      : 'bg-white/[0.04] ring-1 ring-white/10 text-emerald-50/85 hover:bg-white/[0.08]'
                  }`}
                >
                  <span className="text-sm font-bold">{opt.label}</span>
                  <span className="mt-0.5 text-[11px] text-emerald-100/70 leading-snug">{opt.desc}</span>
                </button>
              );
            })}
          </div>

          {(settings.layoutType === 'clusters' || settings.layoutType === 'clusters_pyramid') && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-emerald-100/75 mr-1">塊の数</span>
              {CLUSTER_COUNTS.map((cnt) => {
                const active = settings.clusterCount === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, clusterCount: cnt })}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                      active
                        ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                        : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                    }`}
                  >
                    {cnt}分割
                  </button>
                );
              })}
            </div>
          )}

          {(settings.layoutType === 'pyramid' || settings.layoutType === 'clusters_pyramid') && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-emerald-100/75 mr-1">積み上げる段数</span>
                {PYRAMID_LAYERS.map((lv) => {
                  const active = settings.pyramidLayers === lv;
                  return (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, pyramidLayers: lv })}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                        active
                          ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                          : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                      }`}
                    >
                      {lv}段
                    </button>
                  );
                })}
                {layoutPreview.layers < settings.pyramidLayers && (
                  <span className="text-[11px] text-amber-200/80 ml-1">
                    （この盤面サイズでは最大{layoutPreview.layers}段になります）
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-emerald-100/75 mr-1">積み方</span>
                {STACKING_OPTIONS.map((opt) => {
                  const active = settings.pyramidStacking === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, pyramidStacking: opt.id })}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                        active
                          ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                          : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                      }`}
                      title={opt.desc}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <span className="text-[11px] text-emerald-100/60">
                  （{STACKING_OPTIONS.find((o) => o.id === settings.pyramidStacking)?.desc}）
                </span>
              </div>

              {settings.pyramidStacking === 'umazumi' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-emerald-100/75 mr-1">取れない牌の表示</span>
                  {(
                    [
                      { value: true, label: '暗くする' },
                      { value: false, label: '標準表示のまま' },
                    ] as const
                  ).map((opt) => {
                    const active = settings.dimCoveredTilesUmazumi === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() =>
                          onChangeSettings({ ...settings, dimCoveredTilesUmazumi: opt.value })
                        }
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                          active
                            ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                            : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  <span className="text-[11px] text-emerald-100/60">
                    （上の牌に隠れて選択できない牌の明るさを切り替え）
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Active Tile Strip toggle + Zoomable Gallery Screen trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs text-emerald-100/80 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.secretMode || settings.showTileStrip}
                  disabled={settings.secretMode}
                  onChange={(e) => onChangeSettings({ ...settings, showTileStrip: e.target.checked })}
                  className="w-4 h-4 rounded accent-[#e5b346] cursor-pointer disabled:opacity-60"
                />
                <span>プレイ中に使用中の牌を下に一列表示</span>
              </label>
              {settings.secretMode && (
                <span className="text-[11px] text-amber-200/80">（裏モードは常時表示）</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setGalleryOrigin(settings.secretMode ? 'secret' : 'standard');
                setGalleryReturnAnchor('layout');
                setGalleryOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] ring-1 ring-white/12 text-xs font-medium text-amber-200 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>牌一覧を拡大表示</span>
            </button>
          </div>
        </section>

        <div className="h-px bg-white/10" />

        {/* Difficulty */}
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-sm font-semibold text-[#F4EFE4]">難易度</h2>
              <span className="text-xs text-emerald-100/60 tabular-nums">
                {currentDiff.subtitle} · 基準ボーナス {currentDiff.difficultyBonusBase.toLocaleString()}点（最高得点・回数はクッキー保存）
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenScoreboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] ring-1 ring-amber-300/35 text-xs font-medium text-amber-200 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>スコアボード</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {DIFFICULTIES.map((diff) => {
              const active = settings.difficulty === diff.id;
              const stat = difficultyStats[diff.id];
              const rec =
                bestRecords[
                  getRecordKey(
                    diff.id,
                    settings.boardMode,
                    settings.layoutType,
                    settings.secretMode,
                    settings.pyramidStacking,
                  )
                ];
              const overallBest = Math.max(stat.highScore, rec?.highScore ?? 0);
              const hasPlayed = stat.playCount > 0 || Boolean(rec);
              return (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => handleSelectDifficulty(diff.id)}
                  className={`flex flex-col items-start p-3.5 rounded-xl text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    active
                      ? 'bg-[#e5b346]/18 ring-1 ring-[#e5b346] text-[#fff6e0]'
                      : 'bg-white/[0.04] ring-1 ring-white/10 text-emerald-50/85 hover:bg-white/[0.08]'
                  }`}
                >
                  <span className="text-base font-bold leading-tight">{diff.label}</span>
                  <span className="mt-1 text-xs text-emerald-100/65 tabular-nums whitespace-nowrap">
                    {diff.subtitle}
                  </span>
                  {hasPlayed ? (
                    <div className="mt-1.5 space-y-0.5 text-[11px] tabular-nums">
                      <div className="text-amber-200/95 font-semibold whitespace-nowrap">
                        最高 {overallBest.toLocaleString()}点
                      </div>
                      <div className="text-emerald-100/70 whitespace-nowrap">
                        プレー {stat.playCount}回
                        {stat.clearCount > 0 ? `（クリア${stat.clearCount}）` : ''}
                      </div>
                      {rec && rec.highScore !== overallBest && (
                        <div className="text-emerald-100/50 whitespace-nowrap">
                          この設定 {rec.highScore.toLocaleString()}点
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="mt-1.5 text-[11px] text-emerald-100/40 tabular-nums whitespace-nowrap">
                      未プレー
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/10" />

        {/* Time Limit */}
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#F4EFE4]">制限時間</h2>
            <span className="text-xs text-amber-200/90 tabular-nums">
              {settings.timeLimitSec === null
                ? '無制限（時間ボーナスは目標時間基準で計算）'
                : `${formatTime(settings.timeLimitSec)}（プレイ中も延長可能）`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {TIME_PRESETS.map((preset) => {
              const active = settings.timeLimitSec === preset.value;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, timeLimitSec: preset.value })}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    active
                      ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                      : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="text-xs text-emerald-100/75 whitespace-nowrap">任意の時間を入力</span>
            <div className="inline-flex items-center gap-1.5">
              <input
                id="custom-time-min"
                type="number"
                min={0}
                max={180}
                step={1}
                placeholder="0"
                aria-label="制限時間（分）"
                value={settings.timeLimitSec === null ? '' : Math.floor(settings.timeLimitSec / 60)}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const curSec = settings.timeLimitSec === null ? 0 : settings.timeLimitSec % 60;
                  const nextMin =
                    raw === '' ? 0 : Math.min(180, Math.max(0, Math.floor(Number(raw)) || 0));
                  const total = Math.min(10800, nextMin * 60 + curSec);
                  onChangeSettings({ ...settings, timeLimitSec: total > 0 ? total : null });
                }}
                className="w-20 px-2.5 py-1.5 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
              />
              <label htmlFor="custom-time-min" className="text-xs text-emerald-100/75">
                分
              </label>
              <input
                id="custom-time-sec"
                type="number"
                min={0}
                max={59}
                step={1}
                placeholder="0"
                aria-label="制限時間（秒）"
                value={settings.timeLimitSec === null ? '' : settings.timeLimitSec % 60}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const curMin =
                    settings.timeLimitSec === null ? 0 : Math.floor(settings.timeLimitSec / 60);
                  const nextSec = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw)) || 0);
                  const total = Math.min(10800, curMin * 60 + nextSec);
                  onChangeSettings({ ...settings, timeLimitSec: total > 0 ? total : null });
                }}
                className="w-20 px-2.5 py-1.5 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
              />
              <label htmlFor="custom-time-sec" className="text-xs text-emerald-100/75">
                秒
              </label>
            </div>
            <span className="text-[11px] text-emerald-100/55">
              （空欄または0分0秒で「無制限」· 最大180分）
            </span>
          </div>
          {settings.timeLimitSec !== null && (
            <div className="mt-3.5 flex items-center gap-4">
              <span className="text-xs text-emerald-100/60 whitespace-nowrap shrink-0">微調整</span>
              <input
                type="range"
                min={30}
                max={1800}
                step={30}
                value={Math.min(1800, Math.max(30, settings.timeLimitSec))}
                onChange={(e) => onChangeSettings({ ...settings, timeLimitSec: Number(e.target.value) })}
                className="zen-slider flex-1"
                aria-label="制限時間の微調整（秒）"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      timeLimitSec: Math.max(1, (settings.timeLimitSec ?? 300) - 30),
                    })
                  }
                  className="w-7 h-7 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold"
                  aria-label="30秒減らす"
                >
                  −
                </button>
                <span className="w-12 text-center text-xs font-mono tabular-nums text-emerald-50">
                  {formatTime(settings.timeLimitSec)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      timeLimitSec: Math.min(10800, (settings.timeLimitSec ?? 300) + 30),
                    })
                  }
                  className="w-7 h-7 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold"
                  aria-label="30秒増やす"
                >
                  ＋
                </button>
              </div>
            </div>
          )}

          {/* Per-move Time Limit */}
          <div className="mt-5 pt-5 border-t border-white/10">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-[#F4EFE4]">一手の制限時間</h3>
              <span className="text-xs text-amber-200/90 tabular-nums">
                {settings.moveTimeLimitSec === null
                  ? 'なし（スピード加算なし）'
                  : `1手 ${settings.moveTimeLimitSec}秒以内（早いほど最大 +${Math.round(150 * currentDiff.scoreMultiplier)}点/手）`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {MOVE_TIME_PRESETS.map((preset) => {
                const active = settings.moveTimeLimitSec === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, moveTimeLimitSec: preset.value })}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                      active
                        ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                        : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <label htmlFor="custom-move-time" className="text-xs text-emerald-100/75 whitespace-nowrap">
                任意の秒数を入力
              </label>
              <div className="inline-flex items-center gap-1.5">
                <input
                  id="custom-move-time"
                  type="number"
                  min={0}
                  max={300}
                  step={1}
                  placeholder="例: 12"
                  value={settings.moveTimeLimitSec ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      onChangeSettings({ ...settings, moveTimeLimitSec: null });
                      return;
                    }
                    const num = Math.floor(Number(raw));
                    if (!Number.isFinite(num) || num <= 0) {
                      onChangeSettings({ ...settings, moveTimeLimitSec: null });
                      return;
                    }
                    onChangeSettings({
                      ...settings,
                      moveTimeLimitSec: Math.min(300, Math.max(1, num)),
                    });
                  }}
                  className="w-24 px-2.5 py-1.5 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
                />
                <span className="text-xs text-emerald-100/75">秒</span>
              </div>
              <span className="text-[11px] text-emerald-100/55">
                {settings.moveTimeLimitSec === null
                  ? '（空欄または0で「なし」· 1〜300秒まで入力可）'
                  : '（超過すると終了 · 空欄または0で「なし」）'}
              </span>
            </div>
          </div>
        </section>

        <div className="h-px bg-white/10" />

        {/* Help Settings (Count + Cooldown) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#F4EFE4]">ヘルプ回数</h2>
              <span className="text-xs text-amber-200/90 tabular-nums">
                {settings.helpLimit === null
                  ? '無制限'
                  : settings.helpLimit === 0
                    ? '使用不可'
                    : `${settings.helpLimit}回まで`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {HELP_LIMIT_PRESETS.map((preset) => {
                const active = settings.helpLimit === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeSettings({ ...settings, helpLimit: preset.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                      active
                        ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                        : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <label htmlFor="custom-help-limit" className="text-xs text-emerald-100/75 whitespace-nowrap">
                任意の回数を入力
              </label>
              <div className="inline-flex items-center gap-1.5">
                <input
                  id="custom-help-limit"
                  type="number"
                  min={0}
                  max={999}
                  step={1}
                  placeholder="無制限"
                  value={settings.helpLimit ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      onChangeSettings({ ...settings, helpLimit: null });
                      return;
                    }
                    const num = Math.floor(Number(raw));
                    if (!Number.isFinite(num) || num < 0) {
                      onChangeSettings({ ...settings, helpLimit: null });
                      return;
                    }
                    onChangeSettings({
                      ...settings,
                      helpLimit: Math.min(999, num),
                    });
                  }}
                  className="w-24 px-2.5 py-1.5 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
                />
                <span className="text-xs text-emerald-100/75">回</span>
              </div>
              <span className="text-[11px] text-emerald-100/55">
                （空欄で無制限 · 0で使用不可 · 最大999回）
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#F4EFE4]">ヘルプ再使用待機時間</h2>
              <span className="text-xs text-amber-200/90 tabular-nums">
                {settings.helpCooldownSec === 0
                  ? '待機なし'
                  : `使用後 ${settings.helpCooldownSec}秒間不可`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {COOLDOWN_PRESETS.map((preset) => {
                const active = settings.helpCooldownSec === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={settings.helpLimit === 0}
                    onClick={() => onChangeSettings({ ...settings, helpCooldownSec: preset.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-40 ${
                      active
                        ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                        : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            {settings.helpLimit !== 0 && (
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="custom-cooldown" className="text-xs text-emerald-100/65 whitespace-nowrap">
                  任意秒数
                </label>
                <input
                  id="custom-cooldown"
                  type="number"
                  min={0}
                  max={120}
                  value={settings.helpCooldownSec}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(120, Number(e.target.value) || 0));
                    onChangeSettings({ ...settings, helpCooldownSec: val });
                  }}
                  className="w-20 px-2.5 py-1 rounded-md bg-black/30 ring-1 ring-white/15 text-xs font-mono tabular-nums text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
                />
                <span className="text-xs text-emerald-100/60">秒</span>
              </div>
            )}
          </div>
        </section>

        <div className="h-px bg-white/10" />

        {/* Mistake Penalty Settings */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F4EFE4]">ミス（誤答）ペナルティ設定</h2>
            <span className="text-xs text-amber-200/90 tabular-nums">
              {settings.mistakeEscalation
                ? `1回目 −${Math.round(100 * currentDiff.scoreMultiplier)} / 2回目 −${Math.round(200 * currentDiff.scoreMultiplier)} / 3回目 −${Math.round(300 * currentDiff.scoreMultiplier)}...`
                : `毎回 −${Math.round(100 * currentDiff.scoreMultiplier)}点（難易度×${currentDiff.scoreMultiplier}）`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-emerald-100/75 mr-1">回数に応じた減点増加</span>
            <button
              type="button"
              onClick={() => onChangeSettings({ ...settings, mistakeEscalation: true })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                settings.mistakeEscalation
                  ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                  : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
              }`}
            >
              増加する（−100×倍率×回数）
            </button>
            <button
              type="button"
              onClick={() => onChangeSettings({ ...settings, mistakeEscalation: false })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                !settings.mistakeEscalation
                  ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                  : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
              }`}
            >
              固定（毎回 −100×倍率）
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-xs sm:text-sm font-semibold text-[#F4EFE4]">
                  誤答後の選択待機時間
                </h3>
                <span className="text-xs text-amber-200/90 tabular-nums">
                  {settings.mistakeCooldownSec === 0
                    ? '待機なし'
                    : `${settings.mistakeCooldownSec}秒間選択不可`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {MISTAKE_COOLDOWN_PRESETS.map((preset) => {
                  const active = settings.mistakeCooldownSec === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, mistakeCooldownSec: preset.value })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                        active
                          ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                          : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center gap-2.5">
                <label htmlFor="custom-mistake-cooldown" className="text-xs text-emerald-100/70 whitespace-nowrap">
                  任意秒数
                </label>
                <input
                  id="custom-mistake-cooldown"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={settings.mistakeCooldownSec}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isFinite(num) || num <= 0) {
                      onChangeSettings({ ...settings, mistakeCooldownSec: 0 });
                    } else {
                      onChangeSettings({
                        ...settings,
                        mistakeCooldownSec: Math.min(30, Math.round(num * 10) / 10),
                      });
                    }
                  }}
                  className="w-20 px-2.5 py-1 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
                />
                <span className="text-xs text-emerald-100/65">秒（誤答時は選択を自動解除）</span>
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-xs sm:text-sm font-semibold text-[#F4EFE4]">
                  ミス回数の上限
                </h3>
                <span className="text-xs text-amber-200/90 tabular-nums">
                  {settings.mistakeLimit === null
                    ? '無制限'
                    : `${settings.mistakeLimit}回まで（${settings.mistakeLimit + 1}回目で終了）`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {MISTAKE_LIMIT_PRESETS.map((preset) => {
                  const active = settings.mistakeLimit === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, mistakeLimit: preset.value })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-300 ${
                        active
                          ? 'bg-[#e5b346] text-[#10261d] font-semibold'
                          : 'bg-white/[0.05] text-emerald-50/85 ring-1 ring-white/10 hover:bg-white/[0.1]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center gap-2.5">
                <label htmlFor="custom-mistake-limit" className="text-xs text-emerald-100/70 whitespace-nowrap">
                  任意回数
                </label>
                <input
                  id="custom-mistake-limit"
                  type="number"
                  min={0}
                  max={99}
                  step={1}
                  placeholder="無制限"
                  value={settings.mistakeLimit ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      onChangeSettings({ ...settings, mistakeLimit: null });
                      return;
                    }
                    const num = Math.floor(Number(raw));
                    if (!Number.isFinite(num) || num <= 0) {
                      onChangeSettings({ ...settings, mistakeLimit: null });
                    } else {
                      onChangeSettings({
                        ...settings,
                        mistakeLimit: Math.min(99, num),
                      });
                    }
                  }}
                  className="w-20 px-2.5 py-1 rounded-md bg-black/35 ring-1 ring-white/20 text-xs font-mono tabular-nums text-[#F4EFE4] placeholder:text-emerald-100/35 focus:outline-none focus:ring-amber-300"
                />
                <span className="text-xs text-emerald-100/65">回（空欄/0で無制限）</span>
              </div>
            </div>
          </div>
        </section>

        {/* Actions */}
        <div className="pt-2 flex flex-col gap-3">
          {!canStart && (
            <p className="text-xs text-amber-200/95 text-center sm:text-right">
              ※ 裏モードで遊ぶには画像または動画から2種以上の牌を作成してください
            </p>
          )}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenScoreboard}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-200/90 hover:text-amber-200 transition-colors whitespace-nowrap"
              >
                <Trophy className="w-4 h-4" />
                <span>スコアボード</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRules((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-100/75 hover:text-[#F4EFE4] transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4" />
                <span>ルール・得点計算を見る</span>
              </button>

              <button
                type="button"
                onClick={toggleSecretMode}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300 ${
                  settings.secretMode
                    ? 'bg-amber-300/20 ring-1 ring-amber-300/60 text-amber-200'
                    : 'text-emerald-100/50 hover:text-amber-200/90 hover:bg-white/[0.06]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{settings.secretMode ? '裏モード ON' : '裏モード'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={!canStart}
              onClick={onStart}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-10 py-3.5 rounded-xl bg-[#d9a441] hover:bg-[#e5b34f] active:bg-[#c99635] disabled:opacity-45 disabled:cursor-not-allowed text-[#0e261d] text-base font-bold shadow-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>ゲーム開始</span>
            </button>
          </div>
        </div>

        {/* Inline Rules & Scoring Panel */}
        {showRules && (
          <div className="mt-2 rounded-xl bg-black/28 ring-1 ring-white/10 p-5 text-xs sm:text-sm text-emerald-50/85 space-y-3 relative">
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="absolute top-3.5 right-3.5 p-1 rounded-md text-emerald-100/60 hover:text-white hover:bg-white/10"
              aria-label="ルールを閉じる"
            >
              <X className="w-4 h-4" />
            </button>
            <div>
              <h3 className="font-semibold text-amber-200 mb-1.5">基本ルール・並べ方・裏モード</h3>
              <ul className="space-y-1 leading-relaxed pr-6">
                <li>・同じ牌を直線または<strong>2回以内の直角の曲がり</strong>で結べれば取り除けます（外側1マスの余白も通行可）。</li>
                <li>・<strong>クリア保証</strong>：必ず全取りできる配置で生成されます。</li>
                <li>・<strong>手詰まり有り</strong>：ランダム配置で手詰まりが起こり得ます。終了時に<strong>最大取得可能数</strong>と<strong>最大取得ルートの正解リプレイ</strong>を確認できます。</li>
                <li>・<strong>塊（2〜4分割）</strong>：空き通路で区切られた複数の島に牌を配置します。</li>
                <li>・<strong>ピラミッド（2〜5段）</strong>：上に牌が重なっていない露出した牌だけ選択でき、上段から崩していく立体配置です。<strong>芋積み上げ</strong>（縦揃え）と<strong>馬積み上げ</strong>（半マスずらし）を選べ、馬積みでは取れない牌を暗くするか標準表示のままかも設定できます。</li>
                <li>・<strong>塊 × ピラミッド</strong>：2〜4分割の島それぞれを2〜5段のピラミッドで積み上げた複合配置です。</li>
                <li>・<strong>裏モード</strong>：ファイルまたはURLから画像・動画を取り込み、範囲ドラッグや動画時間(ms)を調整できます。著作権保護のため画像データは保存せず、パス/URL・切り抜き範囲・動画msのみのレシピとして保存・再現できます。</li>
              </ul>
            </div>
            <div className="h-px bg-white/10" />
            <div>
              <h3 className="font-semibold text-amber-200 mb-1.5">得点計算（各モード共通）</h3>
              <ul className="space-y-1 leading-relaxed">
                <li>・<strong>牌取得点</strong>：取り除いた牌 <strong>1枚ごとに 100点</strong>（1ペア＝200点）</li>
                <li>・<strong>難易度ボーナス</strong>：初級 1,000 / 中級 2,500 / 上級 4,500 / 達人 7,000点（進捗率に応じ加算・手詰まり有りモードは ×1.2）</li>
                <li>・<strong>全取りボーナス</strong>：最後まで取り切ると難易度基準点 × 0.8（手詰まり有りは ×1.2）を加算</li>
                <li>・<strong>時間ボーナス</strong>：<strong>全取り時</strong>または<strong>手詰まり到達時</strong>に、目標ペースより速いほど大きく加算</li>
                <li>・<strong>一手スピードボーナス</strong>：<strong>一手の制限時間を設定した場合のみ</strong>、早く取るほど1手ごとに最大 +150点 × 難易度倍率を加算（制限なしは加算なし）</li>
                <li>・<strong>最大到達ボーナス</strong>：手詰まり有りモードで参考最大数に到達すると追加ボーナス</li>
                <li>・<strong>減点（一手戻す）</strong>：1回ごとに <strong>−200点 × 難易度倍率</strong>（初級×1.0 / 中級×1.25 / 上級×1.5 / 達人×2.0）</li>
                <li>・<strong>減点（ヘルプ使用）</strong>：1回ごとに <strong>−500点 × 難易度倍率</strong></li>
                <li>・<strong>減点（ミス・誤答）</strong>：1回ごとに <strong>−100点 × 難易度倍率</strong>（設定ON時は ×ミス回数で増加）。上限を超えるとゲームオーバー（最低スコアは0点）</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {galleryOpen && (
        <TileGalleryModal
          customTiles={customTiles}
          defaultTab={
            (settings.secretMode || galleryOrigin === 'secret') && customTiles.length > 0
              ? 'custom'
              : 'standard'
          }
          origin={settings.secretMode ? 'secret' : galleryOrigin}
          onClose={() => {
            const shouldEnsureSecret = galleryOrigin === 'secret' || settings.secretMode;
            setGalleryOpen(false);
            if (shouldEnsureSecret && !settings.secretMode) {
              onChangeSettings({ ...settings, secretMode: true, showTileStrip: true });
            }
            window.requestAnimationFrame(() => {
              if (galleryReturnAnchor === 'secret') {
                secretSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              } else {
                layoutSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            });
          }}
        />
      )}
    </div>
  );
};
