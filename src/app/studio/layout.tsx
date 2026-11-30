import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/track-quota";
import { Nav } from "./_components/nav";

export default async function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in?redirectTo=/studio");
  }

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <Nav isAdmin={isAdminUser(session.user)} />
      <main className="pt-12">{children}</main>
    </div>
  );
}
