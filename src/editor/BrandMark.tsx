// Midline's mark: a flat line that rises into an M and flattens out again.
// No tile. It draws in currentColor, which .brand-mark sets to the theme
// accent, so it is bright green on dark and deep green on light. The favicon
// in index.html and player.html is the same line in white on a green tile:
// change those too if this changes. Purely decorative: the name sits beside it.
export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand-mark ${className}`.trim()} aria-hidden="true">
      <svg viewBox="0 0 32 32" width="100%" height="100%" focusable="false">
        <path
          d="M2.5 22H7.5V10L16 19L24.5 10V22H29.5"
          fill="none" stroke="currentColor" strokeWidth="3.2"
          strokeLinecap="round" strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
