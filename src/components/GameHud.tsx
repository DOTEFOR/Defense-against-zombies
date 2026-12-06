import React from 'react';
import {
  AIR_SUPPORT_SPECS,
  AirSupportType,
  GameSnapshot,
  UNIT_SPECS,
  Unit,
  UnitType,
} from '../game/types';
import { getUnitSellRefund, getUnitUpgradeCost } from '../game/simulation';
import { AirSupportIcon, UnitIcon } from './UnitIcon';
import {
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface GameHudProps {
  snapshot: GameSnapshot;
  selectedUnit: Unit | null;
  activeTool: UnitType | null;
  activeAirSupport: AirSupportType | null;
  simSpeed: 1 | 2;
  muted: boolean;
  placementError: string | null;
  onSelectTool: (t: UnitType | null) => void;
  onSelectAirSupport: (k: AirSupportType | null) => void;
  onStartWave: () => void;
  onOpenArmory: () => void;
  onUpgradeSelected: () => void;
  onSellSelected: () => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onZoomDelta: (delta: number) => void;
}

const UNIT_ORDER: UnitType[] = [
  'rifle',
  'sniper',
  'mg_bunker',
  'mortar',
  'barricade',
  'evac_station',
];

export const GameHud: React.FC<GameHudProps> = ({
  snapshot,
  selectedUnit,
  activeTool,
  activeAirSupport,
  simSpeed,
  muted,
  placementError,
  onSelectTool,
  onSelectAirSupport,
  onStartWave,
  onOpenArmory,
  onUpgradeSelected,
  onSellSelected,
  onToggleSpeed,
  onToggleMute,
  onPause,
  onRestart,
  onZoomDelta,
}) => {
  const blurOnClick = (e: React.MouseEvent<HTMLButtonElement>, fn: () => void) => {
    e.currentTarget.blur();
    fn();
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
      {/* Top Perimeter Row: Left Telemetry Cluster + Right Utility Controls */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Sector & Survival Telemetry */}
        <div
          className="px-4 py-2.5 rounded border border-slate-700/80 shadow-lg pointer-events-auto"
          style={{ backgroundColor: 'rgba(13, 17, 23, 0.92)' }}
        >
          <div className="text-xs font-medium text-slate-400 truncate max-w-[280px]">
            {snapshot.cityName}
          </div>
          <div className="flex items-baseline gap-5 mt-1">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Ngân sách
              </div>
              <div
                data-testid="hud-budget"
                className="font-display text-2xl font-bold text-amber-400 font-mono-tabular hud-num-stroke leading-none"
              >
                ${snapshot.budget}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Đợt dịch
              </div>
              <div
                data-testid="hud-wave"
                className="font-display text-2xl font-bold text-stone-100 font-mono-tabular hud-num-stroke leading-none"
              >
                {snapshot.wave}/{snapshot.maxWaves}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Dân thường
              </div>
              <div
                data-testid="hud-civilians"
                className="font-display text-2xl font-bold text-emerald-400 font-mono-tabular hud-num-stroke leading-none"
              >
                {snapshot.civiliansAlive + snapshot.civiliansEvacuated}
                <span className="text-xs font-sans font-normal text-slate-400 ml-1">
                  ({snapshot.civiliansEvacuated} thoát)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Tiêu diệt
              </div>
              <div
                data-testid="hud-kills"
                className="font-display text-2xl font-bold text-rose-400 font-mono-tabular hud-num-stroke leading-none"
              >
                {snapshot.kills}
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Compact Utility Buttons */}
        <div
          className="flex items-center gap-1.5 p-1.5 rounded border border-slate-700/80 shadow-lg pointer-events-auto"
          style={{ backgroundColor: 'rgba(13, 17, 23, 0.92)' }}
        >
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, () => onZoomDelta(0.15))}
            aria-label="Phóng to bản đồ"
            title="Phóng to"
            className="w-9 h-9 flex items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, () => onZoomDelta(-0.15))}
            aria-label="Thu nhỏ bản đồ"
            title="Thu nhỏ"
            className="w-9 h-9 flex items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, onToggleSpeed)}
            aria-label={`Tốc độ mô phỏng ${simSpeed}x`}
            title="Đổi tốc độ (1x / 2x)"
            className={`h-9 px-2.5 flex items-center gap-1 rounded text-xs font-bold font-mono-tabular transition-colors cursor-pointer ${
              simSpeed === 2
                ? 'bg-amber-600 text-slate-950'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
            }`}
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>{simSpeed}x</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, onToggleMute)}
            aria-label={muted ? 'Bật âm thanh [M]' : 'Tắt âm thanh [M]'}
            title="Âm thanh [M]"
            className="w-9 h-9 flex items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, onPause)}
            aria-label="Tạm dừng [P]"
            title="Tạm dừng [P]"
            className="w-9 h-9 flex items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => blurOnClick(e, onRestart)}
            aria-label="Chơi lại từ đầu [R]"
            title="Chơi lại [R]"
            className="w-9 h-9 flex items-center justify-center rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Perimeter Dock: Selected Unit Bar + Placement Error + Unified Tactical Command Dock */}
      <div className="flex flex-col items-center gap-2">
        {placementError && (
          <div
            role="status"
            className="px-3.5 py-1.5 rounded border border-rose-500/70 text-xs font-semibold text-rose-200 shadow-md"
            style={{ backgroundColor: 'rgba(69, 10, 10, 0.92)' }}
          >
            {placementError}
          </div>
        )}

        {/* Selected Unit Inspector */}
        {selectedUnit && (
          <div
            className="flex flex-wrap items-center gap-3 px-4 py-2 rounded border border-sky-500/60 shadow-lg pointer-events-auto"
            style={{ backgroundColor: 'rgba(13, 19, 28, 0.94)' }}
          >
            <div className="flex items-center gap-2">
              <UnitIcon type={selectedUnit.type} className="w-5 h-5" />
              <div>
                <div className="text-xs font-bold text-stone-100">
                  {UNIT_SPECS[selectedUnit.type].name} · Cấp {selectedUnit.level}
                </div>
                <div className="text-[11px] text-slate-400 font-mono-tabular">
                  Máu {Math.round(selectedUnit.hp)}/{selectedUnit.maxHp} · Hạ {selectedUnit.kills}
                  {UNIT_SPECS[selectedUnit.type].isMobile && ' · Chuột phải để điều quân'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {selectedUnit.level < 3 ? (
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={snapshot.budget < getUnitUpgradeCost(selectedUnit)}
                  onClick={(e) => blurOnClick(e, onUpgradeSelected)}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Nâng cấp (${getUnitUpgradeCost(selectedUnit)})
                </button>
              ) : (
                <span className="text-xs font-semibold text-amber-400 px-2">Cấp tối đa</span>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => blurOnClick(e, onSellSelected)}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-slate-800 hover:bg-rose-900/80 border border-slate-600 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Thu hồi (+${getUnitSellRefund(selectedUnit)})
              </button>
            </div>
          </div>
        )}

        {/* Unified Bottom Command Dock */}
        <div
          className="flex flex-wrap items-center justify-center gap-2 p-2 rounded-md border border-slate-700/85 shadow-2xl pointer-events-auto max-w-full"
          style={{ backgroundColor: 'rgba(13, 17, 23, 0.94)' }}
        >
          {/* 6 Unit Placement Cards */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {UNIT_ORDER.map((type) => {
              const spec = UNIT_SPECS[type];
              const isSelected = activeTool === type;
              const canAfford = snapshot.budget >= spec.cost;
              return (
                <button
                  key={type}
                  type="button"
                  tabIndex={-1}
                  title={`${spec.name} — ${spec.role}`}
                  onClick={(e) =>
                    blurOnClick(e, () => onSelectTool(isSelected ? null : type))
                  }
                  className={`flex flex-col items-start px-2.5 py-1.5 rounded border transition-colors min-w-[104px] cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-400 text-stone-100'
                      : canAfford
                        ? 'bg-slate-800/85 border-slate-700 text-slate-200 hover:border-slate-500'
                        : 'bg-slate-900/70 border-slate-800 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between w-full gap-2">
                    <UnitIcon type={type} className="w-4 h-4 shrink-0" />
                    <span className="text-[10px] font-mono-tabular text-slate-400">
                      [{spec.hotkey}]
                    </span>
                  </div>
                  <div className="text-xs font-semibold truncate w-full text-left mt-1">
                    {spec.shortName}
                  </div>
                  <div
                    className={`text-[11px] font-mono-tabular font-bold ${
                      canAfford ? 'text-amber-400' : 'text-rose-400'
                    }`}
                  >
                    ${spec.cost}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="w-px h-10 bg-slate-700/80 hidden md:block" />

          {/* Air Support Controls */}
          <div className="flex items-center gap-1.5">
            {(['gunship', 'airstrike'] as AirSupportType[]).map((kind) => {
              const spec = AIR_SUPPORT_SPECS[kind];
              const cd =
                kind === 'gunship' ? snapshot.gunshipCooldown : snapshot.airstrikeCooldown;
              const active = activeAirSupport === kind;
              const ready =
                snapshot.phase === 'combat' && cd <= 0 && snapshot.budget >= spec.cost;
              return (
                <button
                  key={kind}
                  type="button"
                  tabIndex={-1}
                  disabled={snapshot.phase !== 'combat' || cd > 0}
                  title={`${spec.name} — ${spec.desc}`}
                  onClick={(e) =>
                    blurOnClick(e, () => onSelectAirSupport(active ? null : kind))
                  }
                  className={`flex flex-col items-start px-2.5 py-1.5 rounded border transition-colors min-w-[96px] cursor-pointer disabled:opacity-45 ${
                    active
                      ? 'bg-orange-500/25 border-orange-400 text-stone-100'
                      : ready
                        ? 'bg-slate-800/85 border-slate-700 text-slate-200 hover:border-orange-500/70'
                        : 'bg-slate-900/80 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between w-full gap-2">
                    <AirSupportIcon kind={kind} className="w-4 h-4 shrink-0" />
                    <span className="text-[10px] font-mono-tabular text-slate-400">
                      [{spec.hotkey}]
                    </span>
                  </div>
                  <div className="text-xs font-semibold whitespace-nowrap mt-1">
                    {kind === 'gunship' ? 'Trực thăng' : 'Không kích'}
                  </div>
                  <div className="text-[11px] font-mono-tabular font-bold text-orange-400">
                    {cd > 0 ? `${cd.toFixed(0)}s` : `$${spec.cost}`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="w-px h-10 bg-slate-700/80 hidden md:block" />

          {/* Primary Wave Start / Combat Status Action */}
          <div className="flex items-center gap-2">
            {snapshot.commandPoints > 0 && snapshot.phase !== 'combat' && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => blurOnClick(e, onOpenArmory)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-4 h-4" />
                <span>Quân giới ({snapshot.commandPoints})</span>
              </button>
            )}

            {snapshot.phase === 'combat' ? (
              <div className="px-4 py-2 rounded bg-rose-950/80 border border-rose-700/70 text-center min-w-[138px]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                  Đang giao tranh
                </div>
                <div className="text-sm font-bold font-mono-tabular text-stone-100">
                  Còn {snapshot.zombiesRemaining} mục tiêu
                </div>
              </div>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                data-testid="start-wave-btn"
                onClick={(e) => blurOnClick(e, onStartWave)}
                className="flex items-center gap-2 px-4 py-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Bắt đầu Đợt {snapshot.wave}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
