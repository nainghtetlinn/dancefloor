import { Play } from "lucide-react";
import { Nav } from "@/components/nav";
import { Button } from "@/components/ui/button";

export default async function Home() {
  return (
    <main className="min-h-screen flex flex-col">
      <Nav />
      <h1>Dancefloor</h1>
      <Button size={"icon-lg"}>
        <Play />
      </Button>
    </main>
  );
}
