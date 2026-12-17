/* Jesse's verified badge. final3: redrawn to match refs-t80/ref2-tick.jpg exactly: a sunburst of 12 rounded rays in #ED6237,
   a thin white ring gap, an inner filled circle in #BB502E and a thick white rounded check. */
export function PaidPlanMarkGlyph({ className = "", title = "Verified" }: { tier?: string; className?: string; title?: string }) {
  return (
    <svg className={`esi-paid-mark wf-tick ${className}`.trim()} width="18" height="18" viewBox="0 0 24 24" aria-label={title} role="img">
      <title>{title}</title>
      <g stroke="#ED6237" strokeWidth="1.75" strokeLinecap="round">
      <line x1="12.00" y1="2.65" x2="12.00" y2="0.75" />
      <line x1="16.68" y1="3.90" x2="17.62" y2="2.26" />
      <line x1="20.10" y1="7.33" x2="21.74" y2="6.38" />
      <line x1="21.35" y1="12.00" x2="23.25" y2="12.00" />
      <line x1="20.10" y1="16.67" x2="21.74" y2="17.62" />
      <line x1="16.68" y1="20.10" x2="17.62" y2="21.74" />
      <line x1="12.00" y1="21.35" x2="12.00" y2="23.25" />
      <line x1="7.33" y1="20.10" x2="6.38" y2="21.74" />
      <line x1="3.90" y1="16.67" x2="2.26" y2="17.62" />
      <line x1="2.65" y1="12.00" x2="0.75" y2="12.00" />
      <line x1="3.90" y1="7.32" x2="2.26" y2="6.37" />
      <line x1="7.32" y1="3.90" x2="6.37" y2="2.26" />
      </g>
      <circle cx="12" cy="12" r="8.75" fill="#ED6237" />
      <circle cx="12" cy="12" r="7.95" fill="#ffffff" />
      <circle cx="12" cy="12" r="7.35" fill="#BB502E" />
      <path d="M8.05 12.25 10.75 14.95 16.05 9.35" fill="none" stroke="#ffffff" strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export type PaidMarkTier = "plus" | "pro" | "pro_plus" | "beta" | "staff";
