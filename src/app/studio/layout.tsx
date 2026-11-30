import { Nav } from "./_components/nav";

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <Nav />
      <main className="h-full pt-12">{children}</main>
    </div>
  );
}
