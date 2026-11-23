import { UserButton } from "@/components/auth/user/user-button";
import { ModeToggle } from "@/components/mode-toggle";

export const Nav = () => {
  return (
    <nav className="fixed inset-x-0 top-0 z-50 mx-auto bg-background px-2 2xl:container lg:px-4">
      <div className="flex h-12 w-full items-center justify-between">
        <h4 className="flex items-center gap-1 font-bold text-lg uppercase">
          <span>Dance</span>
          <span className="block h-3 w-3 rounded-full bg-primary" />
          <span>floor</span>
          <span className="font-normal">/ studio</span>
        </h4>

        <div className="flex items-center gap-2">
          <ModeToggle />
          <UserButton size="icon" hideSettings />
        </div>
      </div>
    </nav>
  );
};
