import React from 'react';
import type { HolikDef } from '../types/holik';

interface HolikAvatarProps {
  holik: HolikDef;
  size?: number;
  className?: string;
}

export const HolikAvatar: React.FC<HolikAvatarProps> = ({ holik, size = 48, className = '' }) => {
  const gradId = `hgrad-${holik.id}`;
  const isRainbow = holik.effect === 'color_shift';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 overflow-visible ${className}`}
      aria-hidden="true"
    >
      <defs>
        {isRainbow ? (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e">
              <animate
                attributeName="stop-color"
                values="#f43f5e;#eab308;#22d3ee;#a855f7;#f43f5e"
                dur="3.6s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#22d3ee">
              <animate
                attributeName="stop-color"
                values="#22d3ee;#a855f7;#f43f5e;#eab308;#22d3ee"
                dur="3.6s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>
        ) : (
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor={holik.glowColor} />
            <stop offset="48%" stopColor={holik.baseColor} />
            <stop offset="100%" stopColor={holik.accentColor} />
          </radialGradient>
        )}
      </defs>

      {/* Subtle ambient glow for special effects */}
      {holik.effect !== 'solid' && (
        <circle
          cx="32"
          cy="34"
          r="25"
          fill="none"
          stroke={holik.glowColor}
          strokeOpacity="0.4"
          strokeWidth="2"
          strokeDasharray={holik.effect === 'electric_sparks' ? '5 4' : undefined}
        />
      )}

      {/* Wings behind body */}
      {holik.accessory === 'wings' && (
        <g fill="#e0f2fe" fillOpacity="0.88">
          <ellipse cx="10" cy="34" rx="8" ry="4.5" transform="rotate(-24 10 34)" />
          <ellipse cx="54" cy="34" rx="8" ry="4.5" transform="rotate(24 54 34)" />
        </g>
      )}

      {/* Body sphere */}
      <circle cx="32" cy="34" r="19" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />

      {/* Internal effect highlights */}
      {holik.effect === 'galaxy_swirl' && (
        <path
          d="M22 36 A11 11 0 0 1 42 32"
          fill="none"
          stroke="#e0f2fe"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
      )}
      {holik.effect === 'lava_core' && (
        <circle cx="32" cy="39" r="7" fill="#fef08a" opacity="0.45" />
      )}
      {holik.effect === 'pixel_glitch' && (
        <rect x="19" y="38" width="11" height="4" rx="1" fill={holik.accentColor} opacity="0.85" />
      )}

      {/* Cute Holik Eyes */}
      <circle cx="25.5" cy="31" r="3.4" fill="#ffffff" />
      <circle cx="38.5" cy="31" r="3.4" fill="#ffffff" />
      <circle cx="26.2" cy="31.2" r="1.9" fill="#0f172a" />
      <circle cx="39.2" cy="31.2" r="1.9" fill="#0f172a" />

      {/* Accessories */}
      {holik.accessory === 'pirate_eyepatch' && (
        <g>
          <line x1="16" y1="22" x2="48" y2="39" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="38.5" cy="31" rx="5.2" ry="4.6" fill="#090d16" stroke="#fbbf24" strokeWidth="1.2" />
        </g>
      )}

      {holik.accessory === 'sunglasses' && (
        <g>
          <rect x="19" y="27" width="11.5" height="7.5" rx="2.2" fill="#020617" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="33.5" y="27" width="11.5" height="7.5" rx="2.2" fill="#020617" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="30.5" y1="30" x2="33.5" y2="30" stroke="#cbd5e1" strokeWidth="1.6" />
        </g>
      )}

      {holik.accessory === 'cyber_visor' && (
        <rect
          x="18"
          y="27.2"
          width="28"
          height="7.5"
          rx="3"
          fill="rgba(34,211,238,0.82)"
          stroke="#ffffff"
          strokeWidth="1.2"
        />
      )}

      {holik.accessory === 'crown' && (
        <polygon
          points="20,17 18,7 26,12 32,4 38,12 46,7 44,17"
          fill="#fbbf24"
          stroke="#78350f"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}

      {holik.accessory === 'wizard_hat' && (
        <g>
          <ellipse cx="32" cy="17" rx="18" ry="4" fill="#312e81" />
          <polygon points="20,17 34,2 44,17" fill="#312e81" />
          <circle cx="33" cy="10" r="2.2" fill="#fde047" />
        </g>
      )}

      {holik.accessory === 'angel_halo' && (
        <ellipse cx="32" cy="10" rx="12" ry="3.5" fill="none" stroke="#fde047" strokeWidth="2.6" />
      )}

      {holik.accessory === 'devil_horns' && (
        <g fill="#e11d48">
          <path d="M24 19 Q15 13 17 5 Q23 11 26 17 Z" />
          <path d="M40 19 Q49 13 47 5 Q41 11 38 17 Z" />
        </g>
      )}

      {holik.accessory === 'ninja_band' && (
        <g>
          <rect x="14" y="20" width="36" height="5" rx="2" fill="#dc2626" />
          <polygon points="49,22 59,18 57,26" fill="#dc2626" />
        </g>
      )}

      {holik.accessory === 'headphones' && (
        <g>
          <path d="M12 34 A20 20 0 0 1 52 34" fill="none" stroke="#0f172a" strokeWidth="3.2" />
          <circle cx="12" cy="34" r="5" fill={holik.accentColor} stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="52" cy="34" r="5" fill={holik.accentColor} stroke="#0f172a" strokeWidth="1.2" />
        </g>
      )}

      {holik.accessory === 'goggles' && (
        <g fill="rgba(186,230,253,0.4)" stroke="#d97706" strokeWidth="2">
          <circle cx="25.5" cy="31" r="5.2" />
          <circle cx="38.5" cy="31" r="5.2" />
          <line x1="30.7" y1="31" x2="33.3" y2="31" />
        </g>
      )}

      {holik.accessory === 'leaf_sprout' && (
        <g>
          <line x1="32" y1="15" x2="32" y2="7" stroke="#16a34a" strokeWidth="2.2" />
          <ellipse cx="27" cy="7" rx="4.5" ry="2.3" transform="rotate(-25 27 7)" fill="#4ade80" />
          <ellipse cx="37" cy="7" rx="4.5" ry="2.3" transform="rotate(25 37 7)" fill="#4ade80" />
        </g>
      )}

      {holik.accessory === 'antenna' && (
        <g>
          <line x1="32" y1="15" x2="32" y2="7" stroke="#94a3b8" strokeWidth="2" />
          <circle cx="32" cy="6" r="3.4" fill={holik.glowColor} />
        </g>
      )}

      {holik.accessory === 'shield_crest' && (
        <path d="M13 38 A21 21 0 0 0 51 38" fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
      )}

      {holik.accessory === 'star_badge' && (
        <circle cx="32" cy="43" r="3.4" fill="#fde047" stroke="#ca8a04" strokeWidth="0.9" />
      )}
    </svg>
  );
};
