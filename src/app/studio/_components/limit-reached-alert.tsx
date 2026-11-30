import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export const LimitReachedAlert = (quota: { limit: number; count: number }) => {
  return (
    <Alert className="mb-6 border-destructive/40">
      <AlertCircle className="size-4 text-destructive" />
      <AlertTitle>
        Track limit reached ({quota.count} / {quota.limit} Tracks)
      </AlertTitle>
      <AlertDescription>
        Non-admin Creators can store up to {quota.limit} Tracks (draft and
        published combined). Delete an existing Track to free a slot before
        creating a new one.
      </AlertDescription>
    </Alert>
  );
};
