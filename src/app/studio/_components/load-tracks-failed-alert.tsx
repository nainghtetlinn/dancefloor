import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export const LoadTracksFailedAlert = ({ refetch }: { refetch: () => void }) => {
  return (
    <Alert variant="destructive">
      <AlertCircle className="size-4" />
      <AlertTitle>Could not load your Tracks</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>Please check your connection and try again.</span>
        <Button type="button" variant="outline" size="sm" onClick={refetch}>
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
};
