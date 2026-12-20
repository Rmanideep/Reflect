export function ProBadge({
  className = "",
  tone = "light",
}: {
  className?: string;
  /** "dark" for dark backgrounds such as the workspace sidebar. */
  tone?: "light" | "dark";
}) {
  const colors = tone === "dark" ? "bg-[#d4a024] text-[#1f3522]" : "bg-accent text-white";
  return (
    <span
      className={`inline-flex items-center rounded-full px-1.5 py-px text-[9px] font-semibold uppercase leading-[14px] tracking-[0.08em] ${colors} ${className}`}
    >
      Pro
    </span>
  );
}
