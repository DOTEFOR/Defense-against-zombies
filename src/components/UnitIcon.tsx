import React from 'react';
import { AirSupportType, UnitType } from '../game/types';

export const UnitIcon: React.FC<{ type: UnitType; className?: string }> = ({
  type,
  className = 'w-5 h-5',
}) => {
  if (type === 'rifle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="10" cy="12" r="5" fill="#4d6149" stroke="#0f172a" strokeWidth="1.5" />
        <rect x="13" y="10.5" width="9" height="3" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
      </svg>
    );
  }
  if (type === 'sniper') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="8" stroke="#38bdf8" strokeWidth="1.5" />
        <path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2" fill="#f59e0b" />
      </svg>
    );
  }
  if (type === 'mg_bunker') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="11" cy="12" r="7.5" fill="#8b7355" stroke="#0f172a" strokeWidth="1.5" />
        <circle cx="10" cy="12" r="3.5" fill="#3f4f3c" />
        <rect x="12" y="10.5" width="10" height="3" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />
      </svg>
    );
  }
  if (type === 'mortar') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="8" fill="#786348" stroke="#0f172a" strokeWidth="1.5" />
        <rect x="9" y="6" width="6" height="12" rx="2" transform="rotate(30 12 12)" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.2" />
      </svg>
    );
  }
  if (type === 'barricade') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="6" width="16" height="12" rx="1.5" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M7 6l-2 12M13 6l-2 12M19 6l-2 12" stroke="#eab308" strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" fill="#1e3a34" stroke="#34d399" strokeWidth="1.6" />
      <path d="M12 8v8M8 12h8" stroke="#ecfdf5" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
};

export const AirSupportIcon: React.FC<{ kind: AirSupportType; className?: string }> = ({
  kind,
  className = 'w-5 h-5',
}) => {
  if (kind === 'gunship') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <ellipse cx="12" cy="12" rx="4" ry="7" fill="#64748b" stroke="#0f172a" strokeWidth="1.4" />
        <path d="M4 12h16M7 5l10 14M17 5L7 19" stroke="#e2e8f0" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 3l3 7 6 3-6 2-1 6-2-2-2 2-1-6-6-2 6-3 3-7z" fill="#f97316" stroke="#0f172a" strokeWidth="1.3" />
    </svg>
  );
};
