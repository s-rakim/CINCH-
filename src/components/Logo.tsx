/** Cinch mark: a buckle (the "cinch") with a red stamp dot. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--logo-bg, #1E3A5F)" />
      <path d="M20 22c0-4 3-7 7-7h10c4 0 7 3 7 7v20c0 4-3 7-7 7H27c-4 0-7-3-7-7" fill="none" stroke="#F3E6BE" strokeWidth="5" strokeLinecap="round" />
      <path d="M14 32h22" stroke="#F3E6BE" strokeWidth="5" strokeLinecap="round" />
      <circle cx="40" cy="32" r="4" fill="#E2574C" />
    </svg>
  )
}
