import { notFound, redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { auth } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/track-quota";
import { Nav } from "./_components/nav";

async function AdminGate({ children }: { children: ReactNode }) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in?redirectTo=/admin");
  }
  if (!isAdminUser(session.user)) {
    notFound();
  }

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <Nav />
      <main className="pt-12">{children}</main>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={null}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}
