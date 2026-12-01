import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const LimitReached = (quota: { count: number; limit: number }) => {
  return (
    <div className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Track limit reached</CardTitle>
            <Badge
              variant="destructive"
              className="font-mono text-xs tabular-nums"
            >
              {quota.count} / {quota.limit} Tracks
            </Badge>
          </div>
          <CardDescription>
            Non-admin Creators can store up to {quota.limit} Tracks (draft and
            published combined).
          </CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          Delete an existing Track in Studio to free a slot before creating a
          new one.
        </CardContent>
        <CardFooter>
          <Button
            nativeButton={false}
            className="w-full"
            render={<Link href="/studio" />}
          >
            <ArrowLeft data-icon="inline-start" className="size-4" />
            Back to Studio
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
};
