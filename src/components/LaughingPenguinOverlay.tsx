import React from 'react';

interface LaughingPenguinOverlayProps {
  visible: boolean;
}

export const LaughingPenguinOverlay: React.FC<LaughingPenguinOverlayProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      data-testid="laughing-penguin-overlay"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
    >
      <div className="relative flex flex-col items-center justify-center rounded-3xl border border-sky-400/35 bg-slate-900/95 px-6 py-6 sm:px-9 sm:py-8 shadow-2xl shadow-black/80 max-w-sm w-full text-center">
        <div className="w-64 h-60 sm:w-72 sm:h-64 flex items-center justify-center">
          <svg
            viewBox="0 0 340 310"
            className="w-full h-full overflow-visible select-none"
            role="img"
            aria-label="פינגווין צוחק בקול רם"
          >
            <defs>
              <radialGradient id="penguin-glow" cx="50%" cy="52%" r="48%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
                <stop offset="60%" stopColor="#6366f1" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="penguin-plumage" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="48%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
              <linearGradient id="penguin-belly" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="72%" stopColor="#f1f5f9" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </linearGradient>
              <linearGradient id="penguin-beak" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
              <linearGradient id="penguin-mouth-inside" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#450a0a" />
                <stop offset="100%" stopColor="#9f1239" />
              </linearGradient>
              <linearGradient id="penguin-ice" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.12" />
                <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.12" />
              </linearGradient>
              <linearGradient id="penguin-tear" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#bae6fd" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>

            {/* Arctic spotlight & icy shadow ground */}
            <circle cx="170" cy="158" r="134" fill="url(#penguin-glow)" />
            <ellipse cx="170" cy="274" rx="92" ry="15" fill="url(#penguin-ice)" />
            <ellipse cx="170" cy="272" rx="68" ry="8" fill="#020617" opacity="0.55" />

            {/* Soundwave & comic laughter rays */}
            <g className="penguin-burst-pulse" strokeLinecap="round" fill="none">
              <path d="M 52 110 Q 34 128 50 148" stroke="#38bdf8" strokeWidth="3.5" opacity="0.85" />
              <path d="M 38 100 Q 14 128 36 158" stroke="#7dd3fc" strokeWidth="2.5" opacity="0.6" />
              <path d="M 288 110 Q 306 128 290 148" stroke="#38bdf8" strokeWidth="3.5" opacity="0.85" />
              <path d="M 302 100 Q 326 128 304 158" stroke="#7dd3fc" strokeWidth="2.5" opacity="0.6" />
              {/* Sparkle stars */}
              <path d="M 62 72 L 66 80 L 74 84 L 66 88 L 62 96 L 58 88 L 50 84 L 58 80 Z" fill="#fbbf24" opacity="0.9" />
              <path d="M 278 66 L 281 73 L 288 76 L 281 79 L 278 86 L 275 79 L 268 76 L 275 73 Z" fill="#38bdf8" opacity="0.9" />
            </g>

            {/* Comic Speech Burst on top right */}
            <g className="penguin-burst-pulse">
              <path
                d="M 244 26 L 260 16 L 272 28 L 292 20 L 294 38 L 314 42 L 304 58 L 320 70 L 300 78 L 304 94 L 282 88 L 268 98 L 260 84 L 240 88 L 244 70 L 228 62 L 242 48 L 234 32 Z"
                fill="#fbbf24"
                stroke="#fef3c7"
                strokeWidth="2"
              />
              <text
                x="275"
                y="63"
                textAnchor="middle"
                fill="#0f172a"
                fontSize="16"
                fontWeight="900"
                fontFamily="Heebo, sans-serif"
                transform="rotate(-8 275 58)"
              >
                חחח!!
              </text>
            </g>

            {/* Secondary Comic Callout on top left */}
            <g className="penguin-burst-pulse">
              <path
                d="M 34 42 L 50 34 L 58 46 L 76 38 L 78 52 L 94 56 L 84 68 L 94 82 L 76 82 L 66 94 L 56 80 L 38 82 L 42 68 L 26 60 L 38 50 Z"
                fill="#38bdf8"
                stroke="#e0f2fe"
                strokeWidth="1.8"
              />
              <text
                x="61"
                y="67"
                textAnchor="middle"
                fill="#082f49"
                fontSize="12"
                fontWeight="900"
                fontFamily="Heebo, sans-serif"
                transform="rotate(9 61 63)"
              >
                חה חה!
              </text>
            </g>

            {/* Main Animated Penguin Body */}
            <g className="penguin-laugh-bounce">
              {/* Feet kicking happily */}
              <g>
                <path
                  d="M 122 254 Q 100 262 96 271 Q 108 275 117 269 Q 124 276 132 269 Q 140 274 146 266 Q 142 255 130 252 Z"
                  fill="url(#penguin-beak)"
                  stroke="#92400e"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M 218 254 Q 240 262 244 271 Q 232 275 223 269 Q 216 276 208 269 Q 200 274 194 266 Q 198 255 210 252 Z"
                  fill="url(#penguin-beak)"
                  stroke="#92400e"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </g>

              {/* Left Flapping Wing */}
              <g className="penguin-wing-left">
                <path
                  d="M 102 152 C 62 128 42 102 52 88 C 60 76 88 94 114 132 Z"
                  fill="url(#penguin-plumage)"
                  stroke="#475569"
                  strokeWidth="2"
                />
                <path
                  d="M 64 96 C 72 95 90 109 107 132"
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </g>

              {/* Right Flapping Wing */}
              <g className="penguin-wing-right">
                <path
                  d="M 238 152 C 278 128 298 102 288 88 C 280 76 252 94 226 132 Z"
                  fill="url(#penguin-plumage)"
                  stroke="#475569"
                  strokeWidth="2"
                />
                <path
                  d="M 276 96 C 268 95 250 109 233 132"
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </g>

              {/* Plump Torso */}
              <path
                d="M 170 68 C 218 68 244 112 244 176 C 244 232 214 260 170 260 C 126 260 96 232 96 176 C 96 112 122 68 170 68 Z"
                fill="url(#penguin-plumage)"
                stroke="#475569"
                strokeWidth="2.4"
              />

              {/* Glossy Head Crest Tuft */}
              <path
                d="M 164 70 Q 158 50 170 56 Q 178 44 182 62 Q 190 54 186 71 Z"
                fill="#1e293b"
                stroke="#475569"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />

              {/* White Heart-Shaped Facial Mask + Plump Belly */}
              <path
                d="M 170 96 C 190 76 218 92 216 122 C 214 134 226 150 226 184 C 226 226 202 248 170 248 C 138 248 114 226 114 184 C 114 150 126 134 124 122 C 122 92 150 76 170 96 Z"
                fill="url(#penguin-belly)"
              />

              {/* Belly Shaking Laughter Creases */}
              <path
                d="M 140 198 Q 170 208 200 198"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M 148 214 Q 170 222 192 214"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="2"
                strokeLinecap="round"
              />

              {/* Rosy Laughing Cheeks */}
              <ellipse cx="132" cy="129" rx="11" ry="6.5" fill="#fb7185" opacity="0.58" />
              <ellipse cx="208" cy="129" rx="11" ry="6.5" fill="#fb7185" opacity="0.58" />

              {/* Happy Squinted Laughing Eyes (^ ^) */}
              <path
                d="M 131 114 Q 144 99 156 113"
                fill="none"
                stroke="#0f172a"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M 184 113 Q 196 99 209 114"
                fill="none"
                stroke="#0f172a"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Eye crinkle laugh lines */}
              <path d="M 124 116 L 117 112" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M 216 116 L 223 112" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />

              {/* Joyful Tears of Laughter */}
              <path
                d="M 124 120 C 117 124 113 132 119 136 C 124 139 129 131 124 120 Z"
                fill="url(#penguin-tear)"
                stroke="#e0f2fe"
                strokeWidth="1"
              />
              <path
                d="M 216 120 C 223 124 227 132 221 136 C 216 139 211 131 216 120 Z"
                fill="url(#penguin-tear)"
                stroke="#e0f2fe"
                strokeWidth="1"
              />

              {/* Wide-Open Laughing Beak */}
              <g>
                {/* Open mouth cavity */}
                <path
                  d="M 150 132 Q 170 120 190 132 Q 186 164 170 167 Q 154 164 150 132 Z"
                  fill="url(#penguin-mouth-inside)"
                  stroke="#92400e"
                  strokeWidth="2"
                />
                {/* Cheerful Pink Tongue */}
                <path
                  d="M 157 151 Q 170 140 183 151 Q 179 162 170 163 Q 161 162 157 151 Z"
                  fill="#fb7185"
                />
                {/* Upper Beak */}
                <path
                  d="M 148 131 Q 170 112 192 131 Q 170 138 148 131 Z"
                  fill="url(#penguin-beak)"
                  stroke="#b45309"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {/* Lower Beak Rim */}
                <path
                  d="M 152 146 Q 170 171 188 146 Q 184 168 170 170 Q 156 168 152 146 Z"
                  fill="url(#penguin-beak)"
                  stroke="#b45309"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                {/* Beak Highlight */}
                <ellipse cx="166" cy="123" rx="6" ry="2.5" fill="#fef9c3" opacity="0.7" />
              </g>
            </g>
          </svg>
        </div>

        <p className="mt-2 text-lg sm:text-xl font-extrabold text-amber-300 tracking-tight">
          חחח! סיסמה שגויה!
        </p>
        <p className="mt-1 text-xs text-slate-300">
          פינגווין המעבדה תפס את הניסיון ומחזיר אותך למעבדה...
        </p>
      </div>
    </div>
  );
};
