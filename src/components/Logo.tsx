/** Wellbeing mark: a W drawn as one stroke, with a dot over the middle so it also reads as a person with open arms. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
      <rect width="64" height="64" rx="12" fill="var(--logo-bg, #9b2a4b)" />
      <path d="M14 25l8.5 19L32 31.5 41.5 44 50 25" fill="none" stroke="var(--logo-fg, #ffffff)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="19" r="4.5" fill="var(--logo-fg, #ffffff)" />
    </svg>
  )
}
