"use client";

import { Shield } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@/components/auth/user/user-button";
import { ModeToggle } from "@/components/mode-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NavProps {
  isAdmin: boolean;
}

export function Nav({ isAdmin }: NavProps) {
  const pathname = usePathname();
  const isMyTracks = pathname === "/studio";

  return (
    <nav
      aria-label="Studio"
      className="fixed inset-x-0 top-0 z-50 border-border border-b bg-background/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex h-12 w-full items-center justify-between px-4 2xl:container lg:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/studio"
            className="flex items-center gap-1 font-bold text-lg uppercase tracking-tight"
          >
            <span>Dance</span>
            <span
              aria-hidden="true"
              className="block size-3 rounded-full bg-primary"
            />
            <span>floor</span>
            <span className="font-normal text-muted-foreground">/ studio</span>
          </Link>

          <div className="flex items-center gap-1">
            <Button
              nativeButton={false}
              variant="ghost"
              size="sm"
              render={<Link href="/studio" />}
              className={cn(
                "text-xs uppercase tracking-wider",
                isMyTracks
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground",
              )}
            >
              My Tracks
            </Button>
            {isAdmin && (
              <Button
                nativeButton={false}
                variant="ghost"
                size="sm"
                render={<Link href="/admin" />}
                className="text-muted-foreground text-xs uppercase tracking-wider"
              >
                <Shield className="size-3.5" />
                Admin
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ModeToggle />
          <UserButton size="icon" hideSettings />
        </div>
      </div>
    </nav>
  );
}
