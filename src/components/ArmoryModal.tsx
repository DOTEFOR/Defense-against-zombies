import React from 'react';
import { GameSnapshot, TECH_UPGRADES, TechUpgradeId } from '../game/types';
import { Check, Play } from 'lucide-react';

interface ArmoryModalProps {
  snapshot: GameSnapshot;
  onUnlockTech: (id: TechUpgradeId) => void;
  onCloseToPlanning: () => void;
  onStartNextWave: () => void;
}

export const ArmoryModal: React.FC<ArmoryModalProps> = ({
  snapshot,
  onUnlockTech,
  onCloseToPlanning,
  onStartNextWave,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 11, 16, 0.8)' }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-2xl rounded-md border border-slate-700 p-6 shadow-2xl"
        style={{ backgroundColor: '#121821' }}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Hoàn thành Đợt {snapshot.wave - 1}
            </div>
            <h2 className="font-display text-3xl font-bold text-stone-100 mt-0.5">
              Quân giới &amp; Nâng cấp Tác chiến
            </h2>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Điểm Quân giới</div>
            <div className="font-display text-3xl font-bold text-sky-400 font-mono-tabular">
              {snapshot.commandPoints}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6">
          {TECH_UPGRADES.map((tech) => {
            const owned = snapshot.unlockedTech.includes(tech.id);
            const canBuy = !owned && snapshot.commandPoints >= tech.cost;
            return (
              <button
                key={tech.id}
                type="button"
                disabled={owned || !canBuy}
                onClick={() => onUnlockTech(tech.id)}
                className={`text-left p-3.5 rounded border transition-colors ${
                  owned
                    ? 'bg-emerald-950/40 border-emerald-600/70 text-emerald-100'
                    : canBuy
                      ? 'bg-slate-800/80 border-slate-600 hover:border-sky-400 text-stone-100 cursor-pointer'
                      : 'bg-slate-900/70 border-slate-800 text-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{tech.name}</span>
                  {owned ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <Check className="w-3.5 h-3.5" /> Đã trang bị
                    </span>
                  ) : (
                    <span className="text-xs font-mono-tabular font-bold text-sky-400">
                      {tech.cost} điểm
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{tech.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCloseToPlanning}
            className="px-4 py-2.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
          >
            Bố trí thêm trên bản đồ
          </button>
          <button
            type="button"
            onClick={onStartNextWave}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-sm font-bold transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Bắt đầu Đợt {snapshot.wave}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
