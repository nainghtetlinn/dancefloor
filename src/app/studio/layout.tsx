import { Shield } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/track-quota";
import { Nav } from "./_components/nav";

async function AdminNavLink() {
  const { data: session } = await auth.getSession();
  if (!isAdminUser(session?.user)) {
    return null;
  }

  return (
    <Button
      nativeButton={false}
      variant="ghost"
      size="sm"
      render={<Link href="/admin" />}
      className="text-muted-foreground text-xs uppercase tracking-wider"
    >
      <Shield className="size-3.5" />
      Admin
    </Button>
  );
}

export default function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <Nav
        adminLink={
          <Suspense fallback={null}>
            <AdminNavLink />
          </Suspense>
        }
      />
      <main className="pt-12">{children}</main>
    </div>
  );
}
