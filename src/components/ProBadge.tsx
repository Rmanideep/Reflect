export function ProBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-accent px-1.5 py-px text-[9px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-white ${className}`}
    >
      Pro
    </span>
  );
}
