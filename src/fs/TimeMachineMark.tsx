type Props = {
  className?: string;
  title?: string;
};

/**
 * Paid / beta / admin identity mark. Dial + check in bold brand accent (not orange).
 * Ported from nanaabat/nana new/esi/components/feed/TimeMachineMark.tsx.
 */
export function TimeMachineMark({
  className = "",
  title = "Time Machine",
}: Props) {
  return (
    <svg
      className={`ii1-tm-mark ${className}`.trim()}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-label={title}
      role="img"
    >
      <title>{title}</title>
      <circle className="ii1-tm-mark__fill" cx="12" cy="12" r="8.2" />
      <circle
        className="ii1-tm-mark__ring"
        cx="12"
        cy="12"
        r="9.15"
        fill="none"
        strokeWidth="1.35"
      />
      {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const x1 = 12 + Math.cos(rad) * 10.15;
        const y1 = 12 + Math.sin(rad) * 10.15;
        const x2 = 12 + Math.cos(rad) * 11.55;
        const y2 = 12 + Math.sin(rad) * 11.55;
        return (
          <line
            key={deg}
            className="ii1-tm-mark__tick"
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            strokeWidth={deg % 90 === 0 ? 1.45 : 1}
            strokeLinecap="round"
          />
        );
      })}
      <path
        className="ii1-tm-mark__check"
        d="M8.1 12.15 10.7 14.7 15.9 9.2"
        fill="none"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
