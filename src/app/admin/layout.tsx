import { UserButton } from "@/components/auth/user/user-button";
import { ModeToggle } from "@/components/mode-toggle";

const Layout = ({ children }: LayoutProps<"/admin">) => {
  return (
    <main className="min-h-screen relative">
      <aside className="absolute top-4 right-4 flex items-center gap-4 lg:top-6 lg:right-6">
        <ModeToggle />
        <UserButton size="icon" hideSettings />
      </aside>
      {children}
    </main>
  );
};

export default Layout;
