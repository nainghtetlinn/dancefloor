import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";

export default async function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center">
      <div>
        <h1>Dancefloor</h1>
        <Button size={"icon-lg"}>
          <Play />
        </Button>
      </div>
    </main>
  );
}
