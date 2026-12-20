export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] items-center justify-center"
      style={{ animation: "fadeUp 0.3s ease-out 0.25s both" }}
    >
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-accent/25 border-t-accent" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
