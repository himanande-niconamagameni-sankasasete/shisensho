import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trophy,
} from 'lucide-react';
import {
  Coord,
  EndReason,
  GameSettings,
  MoveOption,
  MoveRecord,
  ScoreBreakdown,
  formatCoord,
  formatTime,
  formatTurnLabel,
  getDifficultyConfig,
} from '../game/engine';
import { PyramidStackingMode } from '../game/layouts';
import { LayeredBoard, countRemainingTiles3D, replayLayeredBoardToStep } from '../game/layeredEngine';
import { CustomTileItem } from '../game/mediaExtractor';
import { TileArt } from '../game/TileArt';
import { getTileDef } from '../game/tiles';
import { BoardView } from './BoardView';

type ReplayTab = 'player' | 'solution' | 'from_current';

interface ReviewScreenProps {
  endReason: EndReason;
  settings: GameSettings;
  layoutLabel?: string;
  stackingMode?: PyramidStackingMode;
  dimCoveredTilesUmazumi?: boolean;
  customTiles?: CustomTileItem[] | null;
  initialBoard: LayeredBoard;
  playerHistory: MoveRecord[];
  initialSolution: MoveOption[];
  currentStateSolution: MoveOption[] | null;
  maxAchievablePairs: number;
  isFullClearable: boolean;
  isExactMax: boolean;
  scoreBreakdown: ScoreBreakdown;
  elapsedSec: number;
  helpUsedCount: number;
  mistakesCount: number;
  maxCombo: number;
  isNewHighScore: boolean;
  isNewBestTime: boolean;
  previousModeHighScore: number | null;
  previousDifficultyHighScore: number | null;
  onOpenScoreboard: () => void;
  onReplaySame: () => void;
  onBackToSetup: () => void;
}

const END_TITLES: Record<EndReason, string> = {
  cleared: 'クリア達成',
  timeout: '時間切れ',
  move_timeout: '一手時間切れ',
  mistake_limit: 'ミス上限超過',
  deadlock: '手詰まり',
  gave_up: '対局終了',
};

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  endReason,
  settings,
  layoutLabel,
  stackingMode = 'imozumi',
  dimCoveredTilesUmazumi = true,
  customTiles = null,
  initialBoard,
  playerHistory,
  initialSolution,
  currentStateSolution,
  maxAchievablePairs,
  isFullClearable,
  isExactMax,
  scoreBreakdown,
  elapsedSec,
  helpUsedCount,
  mistakesCount,
  maxCombo,
  isNewHighScore,
  isNewBestTime,
  previousModeHighScore,
  previousDifficultyHighScore,
  onOpenScoreboard,
  onReplaySame,
  onBackToSetup,
}) => {
  const diff = getDifficultyConfig(settings.difficulty);
  const totalPairs = Math.floor(countRemainingTiles3D(initialBoard) / 2);
  const isDeadlockMode = settings.boardMode === 'deadlock';
  const effectiveMaxPairs = Math.max(maxAchievablePairs, playerHistory.length);
  const hasMultipleLayers = initialBoard.length > 1;

  const [tab, setTab] = useState<ReplayTab>(endReason === 'cleared' ? 'player' : 'solution');
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const customTileMap = useMemo(() => {
    if (!customTiles || customTiles.length === 0) return null;
    const map = new Map<number, CustomTileItem>();
    for (const t of customTiles) map.set(t.id, t);
    return map;
  }, [customTiles]);

  const getTileName = (tileId: number) => {
    const c = customTileMap?.get(tileId);
    return c ? c.name : getTileDef(tileId).name;
  };

  const fmtCoord = (coord: Coord) =>
    hasMultipleLayers ? `L${(coord.z ?? 0) + 1}·${formatCoord(coord)}` : formatCoord(coord);

  const hasCurrentSolution = Boolean(
    endReason !== 'cleared' && currentStateSolution && currentStateSolution.length > 0,
  );

  // Determine active replay base board & move sequence
  const { baseBoard, moves } = useMemo(() => {
    if (tab === 'player') {
      return { baseBoard: initialBoard, moves: playerHistory };
    }
    if (tab === 'from_current' && hasCurrentSolution && currentStateSolution) {
      return {
        baseBoard: replayLayeredBoardToStep(initialBoard, playerHistory, playerHistory.length),
        moves: currentStateSolution,
      };
    }
    return { baseBoard: initialBoard, moves: initialSolution };
  }, [tab, initialBoard, playerHistory, initialSolution, currentStateSolution, hasCurrentSolution]);

  const maxStep = moves.length;

  const handleSelectTab = (nextTab: ReplayTab) => {
    setIsPlaying(false);
    setTab(nextTab);
  };

  useEffect(() => {
    setStepIndex(moves.length > 0 ? 1 : 0);
    setIsPlaying(false);
  }, [tab, moves.length]);

  useEffect(() => {
    if (!isPlaying) return;
    if (stepIndex >= maxStep) {
      setIsPlaying(false);
      return;
    }
    const intervalMs = speed === 2 ? 520 : speed === 1 ? 1050 : 1800;
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => Math.min(maxStep, prev + 1));
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex, maxStep, speed]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [stepIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setStepIndex((s) => Math.min(maxStep, s + 1));
      } else if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setStepIndex((s) => Math.max(0, s - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        if (maxStep > 0) {
          if (stepIndex >= maxStep) setStepIndex(1);
          setIsPlaying((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [maxStep, stepIndex]);

  const displayBoard = useMemo(() => {
    if (stepIndex <= 0) return baseBoard;
    return replayLayeredBoardToStep(baseBoard, moves, stepIndex - 1);
  }, [baseBoard, moves, stepIndex]);

  const currentMove = stepIndex > 0 && stepIndex <= moves.length ? moves[stepIndex - 1] : null;
  const currentPlayerRecord =
    tab === 'player' && currentMove ? (currentMove as MoveRecord) : null;

  const isFinishedStep = stepIndex === 0 && maxStep === 0;
  const reviewHighlight = currentMove
    ? { a: currentMove.a, b: currentMove.b, path: currentMove.path }
    : null;

  const solutionTabLabel = isFullClearable
    ? `正解の手順（全取り・${initialSolution.length}手）`
    : `最大取得ルート（${initialSolution.length}手 / ${initialSolution.length * 2}枚）`;

  const maxStatusNote = isFullClearable
    ? 'この盤面は全取り可能です'
    : isExactMax
      ? '完全探索による最大数'
      : '探索上限内の最大ルート';

  return (
    <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Header Summary Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/12">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1
              className={`text-3xl sm:text-4xl font-bold tracking-wider ${
                endReason === 'cleared' ? 'text-[#f6d57a]' : 'text-[#F4EFE4]'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {END_TITLES[endReason]}
            </h1>
            {isNewHighScore && (
              <span className="text-xs font-semibold text-amber-300 tracking-wide">
                ハイスコア更新
              </span>
            )}
            {isNewBestTime && (
              <span className="text-xs font-semibold text-emerald-300 tracking-wide">
                最速クリア更新
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-emerald-100/80 tabular-nums">
            {settings.secretMode && (
              <>
                <span className="text-amber-300 font-semibold">裏モード</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{diff.label}</span>
            {layoutLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{layoutLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{isDeadlockMode ? '手詰まり有り' : 'クリア保証'}</span>
            <span aria-hidden="true">·</span>
            <span>経過 {formatTime(elapsedSec)}</span>
            <span aria-hidden="true">·</span>
            <span>
              取得 {playerHistory.length} / {totalPairs}ペア（{playerHistory.length * 2}枚）
            </span>
            <span aria-hidden="true">·</span>
            <span>ヘルプ {helpUsedCount}回</span>
            <span aria-hidden="true">·</span>
            <span>一手戻す {scoreBreakdown.undoUsedCount}回</span>
            <span aria-hidden="true">·</span>
            <span>
              ミス {mistakesCount}
              {settings.mistakeLimit !== null ? ` / 上限${settings.mistakeLimit}回` : '回'}
            </span>
            {maxCombo >= 2 && (
              <>
                <span aria-hidden="true">·</span>
                <span>最大連続 {maxCombo}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenScoreboard}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] ring-1 ring-amber-300/35 text-xs sm:text-sm font-medium text-amber-200 transition-colors whitespace-nowrap"
          >
            <Trophy className="w-4 h-4" />
            <span>スコアボード</span>
          </button>
          <button
            type="button"
            onClick={onBackToSetup}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] ring-1 ring-white/12 text-xs sm:text-sm font-medium text-[#F4EFE4] transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>設定へ戻る</span>
          </button>
          <button
            type="button"
            onClick={onReplaySame}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>同じ条件で再戦</span>
          </button>
        </div>
      </div>

      {/* Score Breakdown + Max Reach Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
        <section className="rounded-xl bg-[#0a271d]/85 ring-1 ring-white/10 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-3 border-b border-white/10">
            <h2 className="text-sm font-semibold text-[#F4EFE4]">スコア内訳</h2>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-xs text-emerald-100/65">合計</span>
              <span className="text-2xl sm:text-3xl font-bold text-[#f6d57a] font-mono">
                {scoreBreakdown.totalScore.toLocaleString()}
              </span>
              <span className="text-xs text-amber-200/80">点</span>
            </div>
          </div>

          {/* Previous Same-Mode High Score Comparison Banner */}
          <div className="mb-3.5 px-3.5 py-2.5 rounded-lg bg-black/30 ring-1 ring-white/10 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-emerald-100/75">過去の同モード最高得点</span>
              {previousModeHighScore === null ? (
                <span className="font-semibold text-amber-200">初記録</span>
              ) : (
                <>
                  <span className="font-mono font-bold text-[#F7F1E3]">
                    {previousModeHighScore.toLocaleString()}点
                  </span>
                  {scoreBreakdown.totalScore > previousModeHighScore ? (
                    <span className="font-semibold text-amber-300">
                      （+{(scoreBreakdown.totalScore - previousModeHighScore).toLocaleString()}点 更新）
                    </span>
                  ) : scoreBreakdown.totalScore === previousModeHighScore ? (
                    <span className="font-medium text-emerald-200">（同点タイ）</span>
                  ) : (
                    <span className="text-emerald-100/60">
                      （差 −{(previousModeHighScore - scoreBreakdown.totalScore).toLocaleString()}点）
                    </span>
                  )}
                </>
              )}
            </div>
            {previousDifficultyHighScore !== null &&
              previousDifficultyHighScore !== previousModeHighScore && (
                <span className="text-[11px] text-emerald-100/65">
                  {diff.label}全体 過去最高: {previousDifficultyHighScore.toLocaleString()}点
                </span>
              )}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-[13px] tabular-nums">
            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">
                牌取得点（{scoreBreakdown.tilesTaken}枚 × 100点）
              </dt>
              <dd className="font-mono font-semibold text-[#F4EFE4]">
                +{scoreBreakdown.tileScore.toLocaleString()}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">
                難易度ボーナス（{diff.label}
                {scoreBreakdown.modeBonusApplied ? ' · 手詰まり有り×1.2' : ''}）
              </dt>
              <dd className="font-mono font-semibold text-[#F4EFE4]">
                +{scoreBreakdown.difficultyBonus.toLocaleString()}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">全取りボーナス</dt>
              <dd
                className={`font-mono font-semibold ${
                  scoreBreakdown.clearBonus > 0 ? 'text-amber-300' : 'text-emerald-100/40'
                }`}
              >
                +{scoreBreakdown.clearBonus.toLocaleString()}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80 truncate" title={scoreBreakdown.timeBonusLabel}>
                {scoreBreakdown.timeBonusLabel}
              </dt>
              <dd
                className={`font-mono font-semibold shrink-0 ${
                  scoreBreakdown.timeBonus > 0 ? 'text-amber-300' : 'text-emerald-100/40'
                }`}
              >
                +{scoreBreakdown.timeBonus.toLocaleString()}
              </dd>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">
                {scoreBreakdown.moveTimeLimitSec === null
                  ? '一手スピードボーナス（制限なしのため加算なし）'
                  : `一手スピードボーナス（1手 ${scoreBreakdown.moveTimeLimitSec}秒制限）`}
              </dt>
              <dd
                className={`font-mono font-semibold shrink-0 ${
                  scoreBreakdown.moveSpeedBonus > 0 ? 'text-amber-300' : 'text-emerald-100/40'
                }`}
              >
                {scoreBreakdown.moveTimeLimitSec === null
                  ? '0'
                  : `+${scoreBreakdown.moveSpeedBonus.toLocaleString()}`}
              </dd>
            </div>

            {isDeadlockMode && (
              <div className="sm:col-span-2 flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
                <dt className="text-emerald-100/80">
                  最大到達ボーナス（手詰まり有り · 参考最大数に到達）
                </dt>
                <dd
                  className={`font-mono font-semibold shrink-0 ${
                    scoreBreakdown.maxReachBonus > 0 ? 'text-amber-300' : 'text-emerald-100/40'
                  }`}
                >
                  +{scoreBreakdown.maxReachBonus.toLocaleString()}
                </dd>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">
                一手戻す減点（{scoreBreakdown.undoUsedCount}回 · −200×{scoreBreakdown.scoreMultiplier}）
              </dt>
              <dd
                className={`font-mono font-semibold shrink-0 ${
                  scoreBreakdown.undoPenalty > 0 ? 'text-red-300' : 'text-emerald-100/40'
                }`}
              >
                {scoreBreakdown.undoPenalty > 0 ? `−${scoreBreakdown.undoPenalty.toLocaleString()}` : '0'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
              <dt className="text-emerald-100/80">
                ヘルプ減点（{scoreBreakdown.helpUsedCount}回 · −500×{scoreBreakdown.scoreMultiplier}）
              </dt>
              <dd
                className={`font-mono font-semibold shrink-0 ${
                  scoreBreakdown.helpPenalty > 0 ? 'text-red-300' : 'text-emerald-100/40'
                }`}
              >
                {scoreBreakdown.helpPenalty > 0 ? `−${scoreBreakdown.helpPenalty.toLocaleString()}` : '0'}
              </dd>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between gap-3 py-1">
              <dt className="text-emerald-100/80">
                ミス減点（{scoreBreakdown.mistakeCount}回 · −100×{scoreBreakdown.scoreMultiplier}
                {scoreBreakdown.mistakeEscalation ? ' · 回数増加' : ' · 固定'}）
              </dt>
              <dd
                className={`font-mono font-semibold shrink-0 ${
                  scoreBreakdown.mistakePenalty > 0 ? 'text-red-300' : 'text-emerald-100/40'
                }`}
              >
                {scoreBreakdown.mistakePenalty > 0
                  ? `−${scoreBreakdown.mistakePenalty.toLocaleString()}`
                  : '0'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Max Achievable Summary Card */}
        <section className="rounded-xl bg-[#0a271d]/85 ring-1 ring-white/10 p-5 flex flex-col justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F4EFE4]">
              {isDeadlockMode ? 'この盤面の最大取得数' : '到達結果'}
            </h2>
            <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-3xl font-bold font-mono text-[#F7F1E3]">
                {effectiveMaxPairs * 2}
              </span>
              <span className="text-xs text-emerald-100/70">
                / {totalPairs * 2}枚（{effectiveMaxPairs}ペア）
              </span>
            </div>
            <p className="mt-1.5 text-xs text-amber-200/85 leading-relaxed">
              {maxStatusNote}
            </p>
          </div>

          <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-xs tabular-nums">
            <span className="text-emerald-100/70">あなたの取得数</span>
            <span className="font-mono font-semibold text-[#F4EFE4]">
              {playerHistory.length * 2}枚（{playerHistory.length}ペア）
            </span>
          </div>
          {effectiveMaxPairs > playerHistory.length && (
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-emerald-100/70">最大との差</span>
              <span className="font-mono text-amber-200/90">
                あと {(effectiveMaxPairs - playerHistory.length) * 2}枚（
                {effectiveMaxPairs - playerHistory.length}ペア）
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/25 ring-1 ring-white/10">
          <button
            type="button"
            onClick={() => handleSelectTab('player')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'player'
                ? 'bg-[#e5b346] text-[#10261d] font-bold'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            自分の手順（{playerHistory.length}手）
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('solution')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'solution'
                ? 'bg-[#e5b346] text-[#10261d] font-bold'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            {solutionTabLabel}
          </button>
          {hasCurrentSolution && currentStateSolution && (
            <button
              type="button"
              onClick={() => handleSelectTab('from_current')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                tab === 'from_current'
                  ? 'bg-[#e5b346] text-[#10261d] font-bold'
                  : 'text-emerald-100/80 hover:text-white'
              }`}
            >
              中断盤面からの続き（{currentStateSolution.length}手）
            </button>
          )}
        </div>

        <div className="text-xs text-emerald-100/65 tabular-nums">
          矢印キーで前後移動 · スペースで再生 / 停止
        </div>
      </div>

      {/* Main Split: Board Replay + Step List */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        <div className="space-y-4">
          <BoardView
            board={displayBoard}
            stackingMode={stackingMode}
            dimCoveredTilesUmazumi={dimCoveredTilesUmazumi}
            customTiles={customTiles}
            reviewHighlight={reviewHighlight}
            activePathTone="review"
            interactive={false}
            showCoords
            compact
          />

          {/* Playback Controls */}
          <div className="rounded-xl bg-[#0a271d]/85 ring-1 ring-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[#F4EFE4] tabular-nums min-w-0">
                {currentMove ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-amber-300">
                      {stepIndex} / {maxStep}手目
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold">{getTileName(currentMove.tileId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-100/80">
                      {formatTurnLabel(currentMove.path.turns)}（{fmtCoord(currentMove.a)} → {fmtCoord(currentMove.b)}）
                    </span>
                    {currentPlayerRecord && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-100/70 font-mono">
                          {formatTime(currentPlayerRecord.elapsedSec)}
                        </span>
                        {currentPlayerRecord.moveDurationSec !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-100/75 font-mono">
                              考慮{currentPlayerRecord.moveDurationSec.toFixed(1)}秒
                              {currentPlayerRecord.moveBonus !== undefined && currentPlayerRecord.moveBonus > 0
                                ? ` (+${currentPlayerRecord.moveBonus}点)`
                                : ''}
                            </span>
                          </>
                        )}
                        {currentPlayerRecord.usedHelp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-medium">ヘルプ使用</span>
                          </>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <span className="text-emerald-100/70">
                    {isFinishedStep
                      ? '取り除いた牌はありません。'
                      : `開始時の盤面（全${maxStep}手）`}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 bg-black/25 p-0.5 rounded-lg shrink-0">
                {([0.5, 1, 2] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums whitespace-nowrap transition-colors ${
                      speed === s
                        ? 'bg-white/18 text-white font-semibold'
                        : 'text-emerald-100/65 hover:text-white'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[11px] font-mono tabular-nums text-emerald-100/60 w-8 text-right">
                {stepIndex}
              </span>
              <input
                type="range"
                min={0}
                max={maxStep}
                value={stepIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setStepIndex(Number(e.target.value));
                }}
                disabled={maxStep === 0}
                className="zen-slider flex-1"
                aria-label="手順スライダー"
              />
              <span className="text-[11px] font-mono tabular-nums text-emerald-100/60 w-8">
                {maxStep}
              </span>
            </div>

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={stepIndex <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(0);
                }}
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 transition-colors"
                aria-label="最初へ"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={stepIndex <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((s) => Math.max(0, s - 1));
                }}
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 transition-colors"
                aria-label="一手戻る"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={maxStep === 0}
                onClick={() => {
                  if (stepIndex >= maxStep) {
                    setStepIndex(1);
                    setIsPlaying(true);
                  } else {
                    setIsPlaying((p) => !p);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] disabled:opacity-35 text-[#0e261d] text-xs font-bold transition-colors whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isPlaying ? '一時停止' : '自動再生'}</span>
              </button>
              <button
                type="button"
                disabled={stepIndex >= maxStep}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((s) => Math.min(maxStep, s + 1));
                }}
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 transition-colors"
                aria-label="一手進む"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={stepIndex >= maxStep}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(maxStep);
                }}
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 transition-colors"
                aria-label="最後へ"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Step History List */}
        <aside className="rounded-xl bg-[#0a271d]/85 ring-1 ring-white/10 overflow-hidden flex flex-col max-h-[540px] xl:max-h-[600px]">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F4EFE4]">
              {tab === 'player'
                ? '自分の手順一覧'
                : tab === 'from_current'
                  ? '中断からの続き手順'
                  : isFullClearable
                    ? '正解の手順一覧'
                    : '最大取得ルート一覧'}
            </h2>
            <span className="text-xs text-emerald-100/60 tabular-nums">{maxStep}手</span>
          </div>

          <div className="overflow-y-auto divide-y divide-white/[0.06] flex-1">
            {maxStep === 0 ? (
              <div className="p-6 text-center text-xs text-emerald-100/60">
                まだ取り除いた手順がありません。
              </div>
            ) : (
              moves.map((move, idx) => {
                const n = idx + 1;
                const isActive = stepIndex === n;
                const rec = tab === 'player' ? (move as MoveRecord) : null;
                const customTile = customTileMap?.get(move.tileId) ?? null;
                return (
                  <button
                    key={n}
                    ref={isActive ? activeRowRef : undefined}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex(n);
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors ${
                      isActive ? 'bg-[#e5b346]/22 text-white' : 'hover:bg-white/[0.06] text-emerald-50/85'
                    }`}
                  >
                    <span
                      className={`w-7 text-right text-xs font-mono tabular-nums shrink-0 ${
                        isActive ? 'text-amber-300 font-semibold' : 'text-emerald-100/50'
                      }`}
                    >
                      {n}
                    </span>
                    <div className="w-7 h-9 rounded-[4px] tile-face p-[2px] shrink-0 overflow-hidden">
                      {customTile ? (
                        <img
                          src={customTile.dataUrl}
                          alt={customTile.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover rounded-[3px]"
                        />
                      ) : (
                        <TileArt tileId={move.tileId} className="w-full h-full" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">
                          {getTileName(move.tileId)}
                        </span>
                        <span className="text-[11px] text-emerald-100/60 shrink-0 tabular-nums">
                          {formatTurnLabel(move.path.turns)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-emerald-100/55 font-mono tabular-nums">
                        <span>
                          {fmtCoord(move.a)}→{fmtCoord(move.b)}
                        </span>
                        {rec && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatTime(rec.elapsedSec)}</span>
                          </>
                        )}
                        {rec?.moveDurationSec !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={rec.moveBonus && rec.moveBonus > 0 ? 'text-amber-200/90' : ''}>
                              {rec.moveDurationSec.toFixed(1)}秒
                              {rec.moveBonus && rec.moveBonus > 0 ? ` +${rec.moveBonus}` : ''}
                            </span>
                          </>
                        )}
                        {rec?.usedHelp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-sans font-medium">ヘルプ</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
