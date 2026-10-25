import Link from "next/link";
import { ModeToggle } from "@/components/mode-toggle";
import { auth } from "@/lib/auth/server";

export default async function Home() {
  const { data: session } = await auth.getSession();

  if (session?.user) {
    return (
      <div className="flex flex-col gap-2 min-h-screen items-center justify-center">
        <h1 className="mb-4 text-4xl">
          Logged in as{" "}
          <span className="font-bold underline">{session.user.name}</span>
          <ModeToggle />
        </h1>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 min-h-screen items-center justify-center">
      <h1 className="mb-4 text-4xl font-bold">Not logged in</h1>
      <div className="flex item-center gap-2">
        <Link
          href="/auth/sign-up"
          className="inline-flex text-lg hover:underline"
        >
          Sign-up
        </Link>
        <Link
          href="/auth/sign-in"
          className="inline-flex text-lg hover:underline"
        >
          Sign-in
        </Link>
      </div>
    </div>
  );
}
