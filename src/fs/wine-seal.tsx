/* Jesse's verified badge, copied verbatim from nanaabat/nana: new/esi/components/projects/PaidPlanMark.tsx (PaidPlanMarkGlyph, the Vault "paid seat tick"),
   styles from new/esi/app/workspace.css (.esi-paid-mark*, copied into wine-feed.css). Wine shows the "beta" tier (12 ticks, darker fill, lighter ring and ticks, plain check):
   it matches her reference badge (checked side by side in shots v11/sbs-badge.png). Only changes: the three @/ imports are inlined below and an optional title prop. */
export type PaidMarkTier = "plus" | "pro" | "pro_plus" | "beta" | "staff";
export function paidMarkTitle(tier: PaidMarkTier): string {
  switch (tier) {
    case "staff":
      return "Staff";
    case "beta":
      return "Beta";
    case "pro_plus":
      return "Pro+";
    case "pro":
      return "Pro";
    default:
      return "Plus";
  }
}

export function PaidPlanMarkGlyph({
  tier,
  className = "",
  title: titleOverride,
}: {
  tier: PaidMarkTier;
  className?: string;
  title?: string;
}) {
  const title = titleOverride || paidMarkTitle(tier);
  const ticks =
    tier === "plus"
      ? [0, 90, 180, 270]
      : tier === "pro"
        ? [0, 45, 90, 135, 180, 225, 270, 315]
        : [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

  return (
    <svg
      className={`esi-paid-mark esi-paid-mark--${tier} ${className}`.trim()}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-label={title}
      role="img"
    >
      <title>{title}</title>
      <circle className="esi-paid-mark__fill" cx="12" cy="12" r="8.2" />
      <circle
        className="esi-paid-mark__ring"
        cx="12"
        cy="12"
        r="9.15"
        fill="none"
        strokeWidth={tier === "pro_plus" || tier === "staff" ? 1.6 : 1.35}
      />
      {ticks.map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const outer = tier === "staff" || tier === "beta" ? 11.7 : 11.55;
        const x1 = 12 + Math.cos(rad) * 10.15;
        const y1 = 12 + Math.sin(rad) * 10.15;
        const x2 = 12 + Math.cos(rad) * outer;
        const y2 = 12 + Math.sin(rad) * outer;
        return (
          <line
            key={deg}
            className="esi-paid-mark__tick"
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            strokeWidth={deg % 90 === 0 ? 1.45 : 1}
            strokeLinecap="round"
          />
        );
      })}
      {tier === "pro_plus" || tier === "staff" ? (
        <path
          className="esi-paid-mark__check"
          d="M7.6 12.05 10.2 14.6 12.15 12.4 16.4 8.7"
          fill="none"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          className="esi-paid-mark__check"
          d="M8.1 12.15 10.7 14.7 15.9 9.2"
          fill="none"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
