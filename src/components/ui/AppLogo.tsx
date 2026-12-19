import { useId } from 'react';

interface AppLogoProps {
  readonly size?: number;
  readonly className?: string;
}

/**
 * 3D animated isometric vault-cube SVG logo for Bank Manager.
 * Combines Persian blue (encrypted ledger), Persian violet (privacy vault),
 * and metallic gold (value & Parseh heritage) with GPU-friendly 3D perspective
 * tilt and a subtle specular sheen sweep. Respects prefers-reduced-motion.
 */
export function AppLogo({ size = 36, className = '' }: AppLogoProps) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `bm-logo-${uid}-${name}`;

  return (
    <span
      className={`bm-logo-stage inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 80 80"
        width={size}
        height={size}
        fill="none"
        className="bm-logo-3d block overflow-visible"
      >
        <defs>
          {/* Ambient glow beneath floating vault cube */}
          <radialGradient id={id('shadow')} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3b2780" stopOpacity="0.4" />
            <stop offset="55%" stopColor="#1c39bb" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#1c39bb" stopOpacity="0" />
          </radialGradient>

          {/* Outer shield halo */}
          <radialGradient id={id('halo')} cx="50%" cy="40%" r="58%">
            <stop offset="0%" stopColor="#f3d778" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#5b2c83" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#1c39bb" stopOpacity="0" />
          </radialGradient>

          {/* Isometric faces */}
          <linearGradient id={id('top')} x1="12%" y1="0%" x2="88%" y2="100%">
            <stop offset="0%" stopColor="#6588ff" />
            <stop offset="48%" stopColor="#3f4cc9" />
            <stop offset="100%" stopColor="#7a46b8" />
          </linearGradient>

          <linearGradient id={id('left')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2e56f0" />
            <stop offset="52%" stopColor="#1c39bb" />
            <stop offset="100%" stopColor="#101d6b" />
          </linearGradient>

          <linearGradient id={id('right')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8644c2" />
            <stop offset="50%" stopColor="#5b2c83" />
            <stop offset="100%" stopColor="#2f134d" />
          </linearGradient>

          {/* Bevel rim metallic gold */}
          <linearGradient id={id('gold')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fff4be" />
            <stop offset="28%" stopColor="#f3d778" />
            <stop offset="65%" stopColor="#d4af37" />
            <stop offset="100%" stopColor="#8f660c" />
          </linearGradient>

          <linearGradient id={id('gold-dark')} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e6c35a" />
            <stop offset="100%" stopColor="#7d5608" />
          </linearGradient>

          {/* Moving specular sheen sweep */}
          <linearGradient id={id('sheen')} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="38%" stopColor="#fff6cc" stopOpacity="0" />
            <stop offset="50%" stopColor="#fff8d6" stopOpacity="0.62" />
            <stop offset="62%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          {/* Clip path matching the full cube silhouette for clean sheen masking */}
          <clipPath id={id('cube-clip')}>
            <polygon points="40,10 66,25 66,53 40,68 14,53 14,25" />
          </clipPath>
        </defs>

        {/* Soft ambient aura behind the 3D cube */}
        <circle cx="40" cy="39" r="32" fill={`url(#${id('halo')})`} className="bm-logo-aura" />

        {/* Grounded elliptical 3D shadow */}
        <ellipse
          cx="40"
          cy="71"
          rx="20"
          ry="4.5"
          fill={`url(#${id('shadow')})`}
          className="bm-logo-shadow"
        />

        {/* Orbiting golden rim ring giving subtle depth */}
        <ellipse
          cx="40"
          cy="39"
          rx="31"
          ry="11"
          stroke={`url(#${id('gold')})`}
          strokeWidth="1.2"
          strokeOpacity="0.45"
          strokeDasharray="10 6"
          transform="rotate(-22 40 39)"
          className="bm-logo-orbit"
        />

        {/* Floating Isometric 3D Vault Cube */}
        <g className="bm-logo-cube">
          {/* Top face */}
          <polygon points="40,10 66,25 40,40 14,25" fill={`url(#${id('top')})`} />

          {/* Left face — Persian Blue (Encrypted Ledger) */}
          <polygon points="14,25 40,40 40,68 14,53" fill={`url(#${id('left')})`} />

          {/* Right face — Persian Violet (Local Privacy Vault) */}
          <polygon points="66,25 40,40 40,68 66,53" fill={`url(#${id('right')})`} />

          {/* Subtle stepped inner bevel on top face (Parseh diamond terrace) */}
          <polygon
            points="40,15.5 55,25 40,34.5 25,25"
            fill="#1f1f59"
            fillOpacity="0.28"
            stroke={`url(#${id('gold')})`}
            strokeWidth="0.9"
            strokeOpacity="0.7"
          />

          {/* Floating inner golden gem / star core on top face */}
          <polygon
            points="40,18.2 49.5,25 40,31.8 30.5,25"
            fill={`url(#${id('gold')})`}
            className="bm-logo-gem"
          />
          <polygon points="40,18.2 49.5,25 40,25" fill="#fff7cc" fillOpacity="0.5" />

          {/* Left face: 3D golden ledger bars (balance / transactions) */}
          <polygon points="20,37 33.5,44.8 33.5,48.6 20,40.8" fill={`url(#${id('gold')})`} />
          <polygon
            points="20,44 29.5,49.5 29.5,53.2 20,47.7"
            fill={`url(#${id('gold')})`}
            fillOpacity="0.9"
          />
          <polygon
            points="20,50.8 25.5,54 25.5,57.2 20,54"
            fill={`url(#${id('gold-dark')})`}
            fillOpacity="0.82"
          />

          {/* Right face: isometric vault dial ring & keyhole centered at (53, 46.5) */}
          <g transform="translate(53 46.5) skewY(-30)">
            <circle
              cx="0"
              cy="0"
              r="8.4"
              fill="none"
              stroke={`url(#${id('gold')})`}
              strokeWidth="1.2"
              strokeOpacity="0.42"
            />
            <circle cx="0" cy="-2" r="4.8" fill={`url(#${id('gold')})`} />
            <polygon points="-2,1 2,1 3.3,8 -3.3,8" fill={`url(#${id('gold-dark')})`} />
            <circle cx="0" cy="-2" r="1.9" fill="#2f134d" />
            <polygon points="-0.85,-0.3 0.85,-0.3 1.3,3.8 -1.3,3.8" fill="#2f134d" />
          </g>

          {/* Crisp specular sheen gliding diagonally across the 3D cube */}
          <g clipPath={`url(#${id('cube-clip')})`}>
            <rect
              x="-50"
              y="0"
              width="60"
              height="80"
              fill={`url(#${id('sheen')})`}
              transform="skewX(-24)"
              className="bm-logo-sheen"
            />
          </g>

          {/* Primary metallic gold chamfered outer & inner ridge strokes */}
          <path
            d="M40 10 L66 25 L66 53 L40 68 L14 53 L14 25 Z"
            stroke={`url(#${id('gold')})`}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M14 25 L40 40 L66 25 M40 40 L40 68"
            stroke="#fff0ad"
            strokeWidth="1.4"
            strokeOpacity="0.88"
            strokeLinejoin="round"
          />
          {/* Corner sparkle highlights */}
          <circle cx="40" cy="10" r="1.8" fill="#fff7cc" className="bm-logo-spark" />
          <circle cx="40" cy="40" r="1.7" fill="#fff4bd" className="bm-logo-spark-alt" />
        </g>
      </svg>
    </span>
  );
}
