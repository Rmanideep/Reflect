export function Logo({
  className = "h-5 w-5",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M12 3a9 9 0 0 1 0 18Z"
        fill={inverted ? "currentColor" : "#1f3522"}
      />
    </svg>
  );
}
