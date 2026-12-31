import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, Trophy, X } from 'lucide-react';
import type { DifficultyStatsMap } from '../game/cookies';
import { BoardMode, DIFFICULTIES, DifficultyId, EndReason, formatTime, getDifficultyConfig } from '../game/engine';
import { ScoreHistoryEntry, formatPlayedAt } from '../game/scoreHistory';

interface ScoreboardModalProps {
  difficultyStats: DifficultyStatsMap;
  history: ScoreHistoryEntry[];
  onClearHistory: () => void;
  onClose: () => void;
}

type SortKey = 'newest' | 'score' | 'fastest';

const END_LABELS: Record<EndReason, string> = {
  cleared: 'クリア',
  timeout: '時間切れ',
  move_timeout: '一手時間切れ',
  mistake_limit: 'ミス上限',
  deadlock: '手詰まり',
  gave_up: '終了',
};

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({
  difficultyStats,
  history,
  onClearHistory,
  onClose,
}) => {
  const [diffFilter, setDiffFilter] = useState<'all' | DifficultyId>('all');
  const [modeFilter, setModeFilter] = useState<'all' | BoardMode>('all');
  const [clearedOnly, setClearedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const totalPlays = useMemo(
    () =>
      DIFFICULTIES.reduce((sum, d) => sum + (difficultyStats[d.id]?.playCount ?? 0), 0),
    [difficultyStats],
  );
  const totalClears = useMemo(
    () =>
      DIFFICULTIES.reduce((sum, d) => sum + (difficultyStats[d.id]?.clearCount ?? 0), 0),
    [difficultyStats],
  );

  const filtered = useMemo(() => {
    const rows = history.filter((entry) => {
      if (diffFilter !== 'all' && entry.difficulty !== diffFilter) return false;
      if (modeFilter !== 'all' && entry.boardMode !== modeFilter) return false;
      if (clearedOnly && entry.endReason !== 'cleared') return false;
      return true;
    });

    if (sortBy === 'score') {
      return [...rows].sort((a, b) => b.score - a.score || a.elapsedSec - b.elapsedSec);
    }
    if (sortBy === 'fastest') {
      return [...rows].sort((a, b) => {
        const ac = a.endReason === 'cleared' ? 0 : 1;
        const bc = b.endReason === 'cleared' ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return a.elapsedSec - b.elapsedSec || b.score - a.score;
      });
    }
    return rows;
  }, [history, diffFilter, modeFilter, clearedOnly, sortBy]);

  const topScoreInView = useMemo(
    () => filtered.reduce((max, r) => Math.max(max, r.score), 0),
    [filtered],
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="スコアボード"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1080px] max-h-[90vh] flex flex-col rounded-2xl bg-[#0a271d] ring-1 ring-amber-300/35 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-white/12 flex flex-wrap items-center justify-between gap-3 bg-[#082118]/90">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-300" />
            <div>
              <h2
                className="text-lg sm:text-xl font-bold tracking-wider text-[#F7F1E3]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                スコアボード
              </h2>
              <p className="text-[11px] text-emerald-100/65 tabular-nums">
                累計プレー {totalPlays}回 · クリア {totalClears}回 · 表示履歴 {history.length}件
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F4EFE4] transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>閉じる</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Per-Difficulty Cookie Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {DIFFICULTIES.map((diff) => {
              const stat = difficultyStats[diff.id];
              return (
                <div
                  key={diff.id}
                  className="rounded-xl bg-black/28 ring-1 ring-white/10 p-3.5 space-y-1 tabular-nums"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-[#F4EFE4]">{diff.label}</span>
                    <span className="text-[11px] text-emerald-100/55">{diff.subtitle.split(' · ')[0]}</span>
                  </div>
                  <div className="text-lg font-bold font-mono text-[#f6d57a]">
                    {stat.playCount > 0 ? `${stat.highScore.toLocaleString()}点` : '—'}
                  </div>
                  <div className="text-[11px] text-emerald-100/70 flex flex-wrap gap-x-2 gap-y-0.5">
                    <span>プレー {stat.playCount}回</span>
                    <span>クリア {stat.clearCount}回</span>
                    {stat.bestTimeSec !== undefined && (
                      <span>最速 {formatTime(stat.bestTimeSec)}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Filter & Sort Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/22 ring-1 ring-white/10 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'easy', 'normal', 'hard', 'master'] as const).map((id) => {
                const active = diffFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDiffFilter(id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#e5b346] text-[#10261d] font-bold'
                        : 'bg-white/[0.05] text-emerald-100/80 hover:bg-white/[0.12]'
                    }`}
                  >
                    {id === 'all' ? '全難易度' : getDifficultyConfig(id).label}
                  </button>
                );
              })}

              <span className="mx-1 text-white/15">|</span>

              {(
                [
                  { id: 'all', label: '全モード' },
                  { id: 'solvable', label: 'クリア保証' },
                  { id: 'deadlock', label: '手詰まり有り' },
                ] as const
              ).map((m) => {
                const active = modeFilter === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModeFilter(m.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-amber-300/25 ring-1 ring-amber-300/60 text-amber-200 font-semibold'
                        : 'bg-white/[0.05] text-emerald-100/75 hover:bg-white/[0.12]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-emerald-100/80 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={clearedOnly}
                  onChange={(e) => setClearedOnly(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#e5b346]"
                />
                <span>クリアのみ</span>
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="並び替え"
                className="px-2.5 py-1 rounded-md bg-black/40 ring-1 ring-white/15 text-xs text-[#F4EFE4] focus:outline-none focus:ring-amber-300"
              >
                <option value="newest">新しい順</option>
                <option value="score">高得点順</option>
                <option value="fastest">クリア速い順</option>
              </select>
            </div>
          </div>

          {/* Results Table */}
          {filtered.length === 0 ? (
            <div className="rounded-xl bg-black/20 ring-1 ring-white/10 py-10 px-4 text-center text-xs sm:text-sm text-emerald-100/60">
              {history.length === 0
                ? 'まだ対局結果の履歴がありません。ゲームを終了するとここに記録が一覧表示されます。'
                : '条件に一致する記録がありません。フィルタを変更してお試しください。'}
            </div>
          ) : (
            <div className="rounded-xl bg-black/22 ring-1 ring-white/10 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums min-w-[760px]">
                <thead>
                  <tr className="border-b border-white/12 bg-black/25 text-emerald-100/70">
                    <th className="py-2.5 px-3 font-medium w-10 text-center">#</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">日時</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">難易度</th>
                    <th className="py-2.5 px-3 font-medium">モード / 並べ方</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">結果</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">得点</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">取得</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">時間</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      H / 戻 / ミス
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filtered.map((entry, idx) => {
                    const isTop = topScoreInView > 0 && entry.score === topScoreInView;
                    return (
                      <tr
                        key={entry.id}
                        className={`transition-colors ${
                          isTop ? 'bg-amber-300/[0.07]' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono text-emerald-100/55">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-emerald-100/75 whitespace-nowrap">
                          {formatPlayedAt(entry.playedAt)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#F4EFE4] whitespace-nowrap">
                          {getDifficultyConfig(entry.difficulty).label}
                        </td>
                        <td className="py-2.5 px-3 text-emerald-100/80">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            {entry.secretMode && (
                              <span className="text-amber-300 font-semibold">裏</span>
                            )}
                            <span>
                              {entry.boardMode === 'deadlock' ? '手詰まり有り' : 'クリア保証'}
                            </span>
                            <span className="text-emerald-100/40">·</span>
                            <span className="text-emerald-100/65">{entry.layoutLabel}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              entry.endReason === 'cleared'
                                ? 'text-amber-300'
                                : 'text-emerald-100/75'
                            }`}
                          >
                            {END_LABELS[entry.endReason]}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                          <span className={isTop ? 'text-[#f6d57a]' : 'text-[#F4EFE4]'}>
                            {entry.score.toLocaleString()}
                          </span>
                          {entry.isNewBest && (
                            <span className="ml-1.5 text-[10px] font-sans font-semibold text-amber-300">
                              更新
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-100/80 whitespace-nowrap">
                          {entry.pairsTaken}/{entry.totalPairs}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-100/80 whitespace-nowrap">
                          {formatTime(entry.elapsedSec)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-100/65 whitespace-nowrap">
                          {entry.helpUsed} / {entry.undoUsed} / {entry.mistakes}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3 border-t border-white/12 bg-[#082118]/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {history.length > 0 &&
              (confirmClear ? (
                <div className="inline-flex items-center gap-2 text-xs">
                  <span className="text-red-200">一覧の履歴をすべて消去しますか？</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-semibold"
                  >
                    消去する
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-emerald-100"
                  >
                    キャンセル
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 text-xs text-emerald-100/55 hover:text-red-200 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>履歴を消去</span>
                </button>
              ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#d9a441] hover:bg-[#e5b34f] text-[#0e261d] text-xs font-bold transition-colors"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
