import Link from "next/link";
import { UserButton } from "@/components/auth/user/user-button";
import { ModeToggle } from "@/components/mode-toggle";

export function Nav() {
  return (
    <nav
      aria-label="Studio"
      className="fixed inset-x-0 top-0 z-50 border-border border-b bg-background/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex h-12 w-full items-center justify-between px-4 2xl:container lg:px-6">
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

        <div className="flex items-center gap-2">
          <ModeToggle />
          <UserButton size="icon" hideSettings />
        </div>
      </div>
    </nav>
  );
}
