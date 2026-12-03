import { Nav } from "@/app/(client)/_components/nav";
import { StageBackdrop } from "@/components/stage-backdrop";
import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_IDS = [
  "track-skeleton-1",
  "track-skeleton-2",
  "track-skeleton-3",
  "track-skeleton-4",
  "track-skeleton-5",
  "track-skeleton-6",
] as const;

function TrackCardSkeleton() {
  return (
    <div className="flex flex-col justify-between rounded-none border border-white/10 bg-[#141633]/80 p-5 backdrop-blur-md">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-14 rounded-none bg-white/10" />
          <Skeleton className="h-4 w-24 rounded-none bg-white/10" />
        </div>
        <Skeleton className="h-6 w-3/4 rounded-none bg-white/15" />
        <Skeleton className="mt-2 h-4 w-1/2 rounded-none bg-white/10" />
        <Skeleton className="mt-4 h-4 w-full rounded-none bg-white/10" />
        <Skeleton className="mt-1.5 h-4 w-5/6 rounded-none bg-white/10" />
      </div>
      <div className="mt-5">
        <Skeleton className="h-4 w-36 rounded-none bg-white/10" />
        <div className="mt-3 flex items-center justify-between gap-3 border-white/10 border-t pt-4">
          <Skeleton className="h-9 w-24 rounded-none bg-white/10" />
          <Skeleton className="h-9 w-24 rounded-full bg-primary/30" />
        </div>
      </div>
    </div>
  );
}

export function TrackSkeletonGrid() {
  return (
    <div
      role="status"
      aria-label="Loading tracks"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {SKELETON_IDS.map((id) => (
        <TrackCardSkeleton key={id} />
      ))}
    </div>
  );
}

export function TracksPageShell({
  searchSlot,
  children,
}: {
  searchSlot: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <StageBackdrop>
      <Nav />

      <main className="container mx-auto px-4 pt-24 pb-16 sm:px-6 lg:px-8 lg:pt-28">
        <header className="mb-8 border-white/10 border-b pb-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <h2>Select Track</h2>
            {searchSlot}
          </div>
        </header>

        {children}
      </main>
    </StageBackdrop>
  );
}

export function TracksScreenFallback() {
  return (
    <TracksPageShell
      searchSlot={
        <Skeleton className="h-10 w-full rounded-none bg-white/10 md:max-w-sm" />
      }
    >
      <TrackSkeletonGrid />
    </TracksPageShell>
  );
}
