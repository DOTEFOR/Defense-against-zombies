import React, { useState } from 'react';
import { CityMap, DifficultyId } from '../game/types';
import { PRESET_CITIES } from '../game/cities';
import { MapPin, Search, ShieldAlert } from 'lucide-react';

interface TitleScreenProps {
  selectedCity: CityMap;
  onSelectCity: (city: CityMap) => void;
  onSearchCustomCity: (query: string) => Promise<void>;
  isSearchingCity: boolean;
  citySearchNote: string | null;
  difficulty: DifficultyId;
  onSelectDifficulty: (d: DifficultyId) => void;
  bestScore: number;
  onStart: () => void;
}

const DIFFICULTIES: Array<{ id: DifficultyId; label: string; desc: string }> = [
  { id: 'standard', label: 'Tiêu chuẩn', desc: 'Ngân sách $680 · Nhịp độ cân bằng' },
  { id: 'tactical', label: 'Thực chiến', desc: 'Ngân sách $580 · Địch đông hơn 20%' },
  { id: 'nightmare', label: 'Ác mộng', desc: 'Ngân sách $520 · Đàn hung hãn cực độ' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedCity,
  onSelectCity,
  onSearchCustomCity,
  isSearchingCity,
  citySearchNote,
  difficulty,
  onSelectDifficulty,
  bestScore,
  onStart,
}) => {
  const [query, setQuery] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || isSearchingCity) return;
    await onSearchCustomCity(query);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Asymmetric dark vignette scrim on the left third for crisp typography legibility */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,12,17,0.94) 0%, rgba(9,12,17,0.82) 38%, rgba(9,12,17,0.28) 72%, rgba(9,12,17,0.18) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col justify-center h-full max-w-xl px-6 py-8 md:px-12 pointer-events-auto overflow-y-auto tactical-scroll">
        {/* Custom Inline SVG Tactical Title Lockup */}
        <div className="flex items-center gap-4 mb-5">
          <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
            <polygon
              points="28,3 51,14 51,34 28,53 5,34 5,14"
              fill="#171e29"
              stroke="#d97706"
              strokeWidth="2.5"
            />
            <circle cx="28" cy="27" r="12" fill="none" stroke="#f59e0b" strokeWidth="2" />
            <path
              d="M28 15v6M28 33v6M16 27h6M34 27h6"
              stroke="#fbbf24"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="28" cy="27" r="3" fill="#dc2626" />
          </svg>
          <div>
            <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-stone-100 leading-none">
              OUTBREAK PROTOCOL
            </h1>
            <p className="text-sm text-amber-400/90 font-medium mt-1">
              Chiến dịch Cô lập &amp; Phòng thủ Đô thị
            </p>
          </div>
        </div>

        <p className="text-sm md:text-base text-slate-300 leading-relaxed mb-6 max-w-md">
          Triển khai hỏa lực, dựng rào chắn ép góc phố và bảo vệ hành lang sơ tán dân thường trước làn sóng lây nhiễm bùng phát trong lòng thành phố thực tế.
        </p>

        {/* Sector / Real-world City Selection */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Khu vực Tác chiến
            </h2>
            {bestScore > 0 && (
              <span className="text-xs font-mono-tabular text-amber-400">
                Kỷ lục: {bestScore.toLocaleString('vi-VN')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
            {PRESET_CITIES.map((city) => {
              const active = selectedCity.id === city.id;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => onSelectCity(city)}
                  className={`text-left px-3 py-2.5 rounded border transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/15 border-amber-500 text-stone-100'
                      : 'bg-slate-900/80 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold truncate">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{city.name}</span>
                  </div>
                  <div className="text-xs text-slate-400 truncate mt-0.5">{city.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* OpenStreetMap Real City Search */}
          <form onSubmit={handleSubmit} className="flex gap-2">
            <label htmlFor="custom-city-input" className="sr-only">
              Tìm thành phố thực tế qua OpenStreetMap
            </label>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="custom-city-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nhập tên thành phố / quận (vd: Đà Nẵng, London)..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-900/90 border border-slate-700 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <button
              type="submit"
              disabled={isSearchingCity || !query.trim()}
              className="px-4 py-2 text-sm font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-600 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSearchingCity ? 'Đang tải...' : 'Tải bản đồ'}
            </button>
          </form>
          {citySearchNote && (
            <p className="text-xs text-emerald-400 mt-1.5">{citySearchNote}</p>
          )}
        </div>

        {/* Difficulty Selector */}
        <div className="mb-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Mức độ Nguy hiểm
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {DIFFICULTIES.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800 border-amber-500 text-stone-100'
                      : 'bg-slate-900/75 border-slate-700/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-sm font-semibold whitespace-nowrap">{d.label}</div>
                  <div className="text-[11px] text-slate-400 leading-tight mt-0.5">{d.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 text-base font-bold bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-slate-950 rounded transition-colors shadow-lg cursor-pointer whitespace-nowrap"
          >
            <ShieldAlert className="w-5 h-5" />
            <span>Bắt đầu Tác chiến</span>
          </button>
        </div>
      </div>

      {/* Bottom flat single-line control hint */}
      <div className="relative z-10 px-6 md:px-12 pb-4 text-xs text-slate-400 whitespace-nowrap overflow-hidden text-ellipsis">
        WASD / Kéo chuột: Di chuyển bản đồ · Cuộn chuột: Thu phóng · Phím 1–6: Chọn lực lượng · Chuột phải: Điều quân · P / Esc: Tạm dừng
      </div>
    </div>
  );
};
