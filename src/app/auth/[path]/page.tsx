import { viewPaths } from "@better-auth-ui/core";
import { notFound } from "next/navigation";
import { Auth } from "@/components/auth/auth";

export function generateStaticParams() {
  return Object.values(viewPaths.auth)
    .filter((path) => path !== viewPaths.auth.signUp)
    .map((path) => ({ path }));
}

export default async function AuthPage({
  params,
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;
  if (path === viewPaths.auth.signUp) {
    notFound();
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Auth path={path} />
    </main>
  );
}
