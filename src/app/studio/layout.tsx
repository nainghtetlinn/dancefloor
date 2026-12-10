import { notFound, redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { isAdminUser } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import { Nav } from "./_components/nav";

async function StudioAdminGate({ children }: { children: ReactNode }) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in?redirectTo=/studio");
  }
  if (!isAdminUser(session.user)) {
    notFound();
  }

  return (
    <div className="relative bg-background text-foreground">
      <Nav />
      {children}
    </div>
  );
}

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <Suspense fallback={null}>
      <StudioAdminGate>{children}</StudioAdminGate>
    </Suspense>
  );
}
