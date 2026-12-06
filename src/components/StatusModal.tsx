import React from 'react';
import { GameSnapshot } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'gameover';
  snapshot: GameSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  mode,
  snapshot,
  onResume,
  onRestart,
  onReturnTitle,
}) => {
  const isVictory = snapshot.outcome === 'victory';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 11, 16, 0.82)' }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-md border border-slate-700 p-6 shadow-2xl"
        style={{ backgroundColor: '#121821' }}
      >
        {mode === 'paused' ? (
          <>
            <h2 className="font-display text-3xl font-bold text-stone-100">
              Tạm dừng Tác chiến
            </h2>
            <p className="text-sm text-slate-400 mt-1 mb-6">
              {snapshot.cityName} · Đợt {snapshot.wave}/{snapshot.maxWaves}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2.5 px-4 rounded bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                Tiếp tục chiến đấu
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2.5 px-4 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-stone-100 font-semibold text-sm transition-colors cursor-pointer"
              >
                Chơi lại khu vực này
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-2.5 px-4 rounded bg-transparent hover:bg-slate-800/70 border border-slate-700 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
              >
                Chọn Thành phố khác
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              className={`text-xs font-bold uppercase tracking-wider ${
                isVictory ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isVictory ? 'Chiến dịch Thành công' : 'Phòng tuyến Thất thủ'}
            </div>
            <h2 className="font-display text-3xl font-bold text-stone-100 mt-1">
              {isVictory ? 'Đã Cô lập Thành phố' : 'Thất bại'}
            </h2>
            <p className="text-sm text-slate-400 mt-1 mb-5">
              {isVictory
                ? `Khu vực ${snapshot.cityName} đã được kiểm soát an toàn sau ${snapshot.maxWaves} đợt dịch.`
                : snapshot.defeatReason || 'Làn sóng lây nhiễm đã áp đảo tuyến phòng thủ.'}
            </p>

            {/* 4 Tabular Metric Tiles */}
            <div className="grid grid-cols-2 gap-3 mb-6">
              <div className="p-3 rounded bg-slate-900/90 border border-slate-800">
                <div className="text-xs text-slate-400">Dân thường an toàn</div>
                <div className="font-display text-2xl font-bold text-emerald-400 font-mono-tabular mt-0.5">
                  {snapshot.civiliansAlive + snapshot.civiliansEvacuated}
                </div>
              </div>
              <div className="p-3 rounded bg-slate-900/90 border border-slate-800">
                <div className="text-xs text-slate-400">Nhiễm bệnh tiêu diệt</div>
                <div className="font-display text-2xl font-bold text-rose-400 font-mono-tabular mt-0.5">
                  {snapshot.kills}
                </div>
              </div>
              <div className="p-3 rounded bg-slate-900/90 border border-slate-800">
                <div className="text-xs text-slate-400">Thiệt hại dân sự (Hỏa lực)</div>
                <div className="font-display text-2xl font-bold text-amber-400 font-mono-tabular mt-0.5">
                  {snapshot.collateralCasualties}
                </div>
              </div>
              <div className="p-3 rounded bg-slate-900/90 border border-slate-800">
                <div className="text-xs text-slate-400">Điểm số / Kỷ lục</div>
                <div className="font-display text-2xl font-bold text-stone-100 font-mono-tabular mt-0.5">
                  {snapshot.score} / {snapshot.bestScore}
                </div>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="flex-1 py-2.5 px-4 rounded bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                Chơi lại
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="py-2.5 px-4 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Đổi bản đồ
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
