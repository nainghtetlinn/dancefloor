import { Nav } from "./_components/nav";

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <div className="relative bg-background text-foreground">
      <Nav />
      {children}
    </div>
  );
}
