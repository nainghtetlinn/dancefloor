import { AlertCircle, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export const LoadingStudioError = ({ refetch }: { refetch: () => void }) => {
  return (
    <div className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8">
      <Alert variant="destructive" className="max-w-md">
        <AlertCircle className="size-4" />
        <AlertTitle>Could not verify your Track quota</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3">
          <span>Please check your connection and try again.</span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={refetch}>
              Retry
            </Button>
            <Button
              nativeButton={false}
              variant="ghost"
              size="sm"
              render={<Link href="/studio" />}
            >
              <ArrowLeft data-icon="inline-start" className="size-4" />
              Back to Studio
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
};
