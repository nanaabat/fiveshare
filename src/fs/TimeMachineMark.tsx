type Props = {
  className?: string;
  title?: string;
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
 * Line verified tick. Nana's TimeMachineMark is a clock dial; the Line screenshot is a
 * solid black scalloped badge with a white check, so this mark uses that badge.
 */
export function TimeMachineMark({
  className = "",
  title = "Verified",
}: Props) {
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
