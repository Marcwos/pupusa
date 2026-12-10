type Props = { size?: number; sleepy?: boolean; className?: string }

/** Pupusa, the pug who hosts the world. Original vector illustration. */
export function Pupusa({ size = 96, sleepy = false, className }: Props) {
  const ink = '#49352C'
  const dark = '#2A1D17'
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} role="img" aria-label="Pupusa the pug">
      <ellipse cx="60" cy="112" rx="34" ry="5" fill={ink} opacity="0.18" />
      <ellipse cx="60" cy="64" rx="43" ry="41" fill="#DCB58C" stroke={ink} strokeWidth="4" />
      {/* folded ears */}
      <path d="M22 40 Q14 20 40 24 Q38 38 26 50 Z" fill={ink} stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      <path d="M98 40 Q106 20 80 24 Q82 38 94 50 Z" fill={ink} stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      {/* forehead wrinkles */}
      <path d="M47 37 q13 -7 26 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M52 44 q8 -4 16 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* dark muzzle mask */}
      <path d="M31 74 C 31 53, 89 53, 89 74 C 89 98, 31 98, 31 74 Z" fill="#6B4F42" />
      {sleepy ? (
        <>
          <path d="M33 61 q9 7 18 0" stroke={dark} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M69 61 q9 7 18 0" stroke={dark} strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="42" cy="61" r="9.5" fill={dark} />
          <circle cx="78" cy="61" r="9.5" fill={dark} />
          <circle cx="45.5" cy="57.5" r="3.4" fill="#fff" />
          <circle cx="81.5" cy="57.5" r="3.4" fill="#fff" />
          <circle cx="39.5" cy="64.5" r="1.4" fill="#fff" />
          <circle cx="75.5" cy="64.5" r="1.4" fill="#fff" />
        </>
      )}
      <ellipse cx="60" cy="73" rx="8.5" ry="5.5" fill={dark} />
      <ellipse cx="57.5" cy="71.5" rx="2.6" ry="1.4" fill="#fff" opacity="0.55" />
      <path d="M60 78 v5" stroke={dark} strokeWidth="3" strokeLinecap="round" />
      <path d="M51 84 q9 6 18 0" stroke={dark} strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M56 86 q4 13 9 0 z" fill="#F2A39C" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
      <circle cx="29" cy="79" r="5" fill="#F2A39C" opacity="0.75" />
      <circle cx="91" cy="79" r="5" fill="#F2A39C" opacity="0.75" />
    </svg>
  )
}
