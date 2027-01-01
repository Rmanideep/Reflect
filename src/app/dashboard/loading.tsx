export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-6 pt-8 pb-24 sm:px-8 lg:pb-8">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="h-44 animate-pulse rounded-[1.75rem] bg-white/80" />
        <div className="h-44 animate-pulse rounded-[1.75rem] bg-white/80" />
        <div className="h-44 animate-pulse rounded-[1.75rem] bg-white/80" />
      </div>
      <div className="h-72 animate-pulse rounded-[1.75rem] bg-white/80" />
    </div>
  );
}
