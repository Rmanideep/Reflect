export default function PracticeLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-6 pt-8 pb-24 sm:px-8 lg:pb-8">
      <div className="h-24 animate-pulse rounded-[1.75rem] bg-white/80" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="h-48 animate-pulse rounded-[1.75rem] bg-white/80" />
        <div className="h-48 animate-pulse rounded-[1.75rem] bg-white/80" />
      </div>
    </div>
  );
}
