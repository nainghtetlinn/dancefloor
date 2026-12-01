import Link from "next/link";
import { UserButton } from "@/components/auth/user/user-button";
import { ModeToggle } from "@/components/mode-toggle";
import { Button } from "@/components/ui/button";

export const Nav = () => {
  return (
    <nav
      aria-label="Admin"
      className="fixed inset-x-0 top-0 z-50 mx-auto border-border/60 border-b bg-background/95 px-2 backdrop-blur-sm 2xl:container lg:px-4"
    >
      <div className="flex h-12 w-full items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link
            href="/admin"
            className="flex items-center gap-1 font-bold text-lg uppercase"
          >
            <span>Dance</span>
            <span className="block h-3 w-3 rounded-full bg-primary" />
            <span>floor</span>
            <span className="font-normal text-muted-foreground">/ admin</span>
          </Link>

          <Button
            nativeButton={false}
            variant="ghost"
            size="sm"
            render={<Link href="/studio" />}
            className="text-muted-foreground text-xs uppercase tracking-wider"
          >
            Studio
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <ModeToggle />
          <UserButton size="icon" hideSettings />
        </div>
      </div>
    </nav>
  );
};
