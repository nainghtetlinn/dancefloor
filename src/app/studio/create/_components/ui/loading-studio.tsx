import { Loader2 } from "lucide-react";

export const LoadingStudio = () => {
  return (
    <div
      role="status"
      aria-label="Checking Track quota"
      className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8"
    >
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <Loader2 className="size-4 animate-spin" />
        <span>Loading Studio...</span>
      </div>
    </div>
  );
};
