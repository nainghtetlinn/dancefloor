import { DancefloorHero } from "@/components/hero";
import { Nav } from "@/components/nav";

export default async function Home() {
  return (
    <main className="relative">
      <Nav />
      <DancefloorHero />
    </main>
  );
}
