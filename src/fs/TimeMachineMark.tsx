type Props = {
  className?: string;
  title?: string;
  /** "seal" = five's Line mark (solid black scalloped badge). "dial" = nana's exact Time Machine check. */
  variant?: "seal" | "dial";
};

/** Same scalloped seal as five's verified mark (10 gentle lobes), filled solid black. */
const SEAL_D = (() => {
  const n = 10, N = 96;
  let d = "";
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const r = 9.2 + 0.85 * Math.cos(n * t);
    d += (i ? "L" : "M") + (12 + r * Math.cos(t)).toFixed(2) + " " + (12 + r * Math.sin(t)).toFixed(2);
  }
  return d + "Z";
})();

/**
 * Verified black check. Two looks, same component:
 *  - "seal" (default, used by the Line cards): solid black scalloped badge with a white check.
 *  - "dial": ported verbatim from nanaabat/nana new/esi/components/feed/TimeMachineMark.tsx. Dark disc, thin ring,
 *    12 ticks and a check. Used on the Mine profile header. Static: no tap action, the title is the hover label.
 */
export function TimeMachineMark({
  className = "",
  title = "Verified",
  variant = "seal",
}: Props) {
  if (variant === "dial") {
    return (
      <svg
        className={`ii1-tm-mark ii1-tm-mark--dial ${className}`.trim()}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        aria-label={title}
        role="img"
      >
        <title>{title}</title>
        <circle className="ii1-tm-mark__fill" cx="12" cy="12" r="8.2" />
        <circle className="ii1-tm-mark__ring" cx="12" cy="12" r="9.15" fill="none" strokeWidth="1.35" />
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
          const rad = ((deg - 90) * Math.PI) / 180;
          return (
            <line
              key={deg}
              className="ii1-tm-mark__tick"
              x1={12 + Math.cos(rad) * 10.15}
              y1={12 + Math.sin(rad) * 10.15}
              x2={12 + Math.cos(rad) * 11.55}
              y2={12 + Math.sin(rad) * 11.55}
              strokeWidth={deg % 90 === 0 ? 1.45 : 1}
              strokeLinecap="round"
            />
          );
        })}
        <path className="ii1-tm-mark__check" d="M8.1 12.15 10.7 14.7 15.9 9.2" fill="none" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg
      className={`ii1-tm-mark ${className}`.trim()}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-label={title}
      role="img"
    >
      <title>{title}</title>
      <path className="ii1-tm-mark__fill" d={SEAL_D} fill="#111111" />
      <path className="ii1-tm-mark__check" d="M7.9 12.3l2.8 2.8 5.5-5.8" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
