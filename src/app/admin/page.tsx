import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin | Dancefloor",
  description: "Moderate Dancefloor Tracks across all Creators.",
};

export default function AdminPage() {
  return (
    <div className="mx-auto w-full px-4 py-8 2xl:container lg:px-6">
      <h1 className="font-bold text-2xl tracking-tight sm:text-3xl">
        Admin Moderation
      </h1>
      <p className="mt-1 text-muted-foreground text-sm">
        Platform Track moderation workspace.
      </p>
    </div>
  );
}
