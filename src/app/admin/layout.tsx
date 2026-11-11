import { Nav } from "./_components/nav";

const Layout = ({ children }: LayoutProps<"/admin">) => {
  return (
    <main className="relative">
      <Nav />
      {children}
    </main>
  );
};

export default Layout;
