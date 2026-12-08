/** Centralized Pingoryx logo component. */

export type LogoVariant = 'icon' | 'full'
export type LogoSize = 'sm' | 'md' | 'lg' | number

export interface LogoProps {
  variant?: LogoVariant
  size?: LogoSize
  className?: string
  /** Override stroke/text color for dark backgrounds. */
  dark?: boolean
  /** Accessible label. Defaults to "Pingoryx". */
  label?: string
}

const SIZE_MAP: Record<string, number> = {
  sm: 24,
  md: 32,
  lg: 48,
}

function sizeToPx(size: LogoSize): number {
  if (typeof size === 'number') return size
  return SIZE_MAP[size] ?? 32
}

export function Logo({
  variant = 'full',
  size = 'md',
  className = '',
  dark = false,
  label = 'Pingoryx',
}: LogoProps) {
  const px = sizeToPx(size)
  const isIcon = variant === 'icon'
  const width = isIcon ? px : Math.round(px * 3.33)
  const height = px

  // Color tokens
  const accent = dark ? '#27C5F5' : '#27C5F5'
  const secondary = dark ? '#101827' : '#3978FF'
  const text = dark ? '#27C5F5' : '#101827'

  if (isIcon) {
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        role="img"
        aria-label={label}
      >
        <circle cx="24" cy="24" r="22" stroke={accent} strokeWidth="2" />
        <circle cx="24" cy="24" r="15" stroke={accent} strokeWidth="1.5" opacity="0.7" />
        <circle cx="24" cy="24" r="8" stroke={secondary} strokeWidth="1.5" opacity="0.8" />
        <circle cx="24" cy="24" r="3" fill={accent} />
        <line x1="24" y1="24" x2="36.8" y2="11.2" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    )
  }

  // Full wordmark
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 160 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={label}
    >
      {/* Radar icon (left) */}
      <circle cx="20" cy="24" r="18" stroke={accent} strokeWidth="2" />
      <circle cx="20" cy="24" r="13" stroke={accent} strokeWidth="1.5" opacity="0.7" />
      <circle cx="20" cy="24" r="6" stroke={secondary} strokeWidth="1.5" opacity="0.8" />
      <circle cx="20" cy="24" r="2.5" fill={accent} />
      <line x1="20" y1="24" x2="34.5" y2="9.8" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
      {/* Wordmark (right) */}
      <text
        x="56"
        y="33"
        fill={text}
        fontFamily="Inter, system-ui, sans-serif"
        fontSize="28"
        fontWeight="600"
        letterSpacing="-0.5"
      >
        pingoryx
      </text>
    </svg>
  )
}

export default Logo
