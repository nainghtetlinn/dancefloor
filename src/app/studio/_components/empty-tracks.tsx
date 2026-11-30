import { Disc3, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const EmptyTracks = ({ canCreate }: { canCreate: boolean }) => {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center py-16 text-center">
      <Disc3 aria-hidden="true" className="mb-3 size-8 text-muted-foreground" />
      <h2 className="font-semibold text-base">No Tracks yet</h2>
      <p className="mt-1 text-muted-foreground text-sm">
        Create your first Track to record choreography and publish it to the
        floor.
      </p>
      {canCreate && (
        <Button
          nativeButton={false}
          render={<Link href="/studio/create" />}
          className="mt-5"
        >
          <Plus data-icon="inline-start" className="size-4" />
          Create Track
        </Button>
      )}
    </div>
  );
};
