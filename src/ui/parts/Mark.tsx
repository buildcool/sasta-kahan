/** Our mark: a price tag that is also a map pin. The same drawing as the app icon (scripts/brand/icon.py). */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-29 -30.5 58 58" aria-hidden="true">
      <g transform="translate(0 -4)">
        <path d="M-6.2 -21H6.2A14.8 14.8 0 0 1 21 -6.2V17.4A3.6 3.6 0 0 1 17.4 21H-6.2A14.8 14.8 0 0 1 -21 6.2V-6.2A14.8 14.8 0 0 1 -6.2 -21Z" fill="#ffb31f" transform="rotate(45)" />
        <circle cy="23" r="2.6" fill="#0b3b2b" />
        <path
          d="M-7 -9H7M-7 -3.4H7M-7 -9H-2.2C2 -9 4.2 -6.4 4.2 -3.4C4.2 -.2 2 2.2 -2.2 2.2H-6L4 10"
          transform="translate(0 -3) scale(1.08)"
          fill="none"
          stroke="#0b3b2b"
          strokeWidth="3.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
