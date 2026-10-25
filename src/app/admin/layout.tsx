import { AccountMenu } from "@/components/account-menu";
import { ModeToggle } from "@/components/mode-toggle";

const Layout = ({ children }: LayoutProps<"/admin">) => {
  return (
    <main className="min-h-screen relative">
      <aside className="absolute top-4 right-4 flex items-center gap-4 lg:top-6 lg:right-6">
        <ModeToggle />
        <AccountMenu />
      </aside>
      {children}
    </main>
  );
};

export default Layout;
