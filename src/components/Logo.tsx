/** Cinch mark: a buckle (the "cinch") drawn in two strokes. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark">
      <rect width="64" height="64" rx="12" fill="var(--logo-bg, #9b2a4b)" />
      <path d="M22 21c0-3.3 2.7-6 6-6h9c3.3 0 6 2.7 6 6v22c0 3.3-2.7 6-6 6h-9c-3.3 0-6-2.7-6-6" fill="none" stroke="var(--logo-fg, #ffffff)" strokeWidth="5" strokeLinecap="round" />
      <path d="M14 32h22" stroke="var(--logo-fg, #ffffff)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}
