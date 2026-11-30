import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

const neonAuthMiddleware = auth.middleware({
  loginUrl: "/auth/sign-in",
  publicRoutes: [
    "/",
    "/tracks",
    "/play",
    "/api/tracks",
    "/api/studio",
    "/api/admin",
  ],
});

export default async function middleware(request: NextRequest) {
  const response = await neonAuthMiddleware(request);

  if (response && [301, 302, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");

    if (location?.includes("/auth/sign-in")) {
      const url = new URL(location, request.url);

      const requestedPath = request.nextUrl.pathname + request.nextUrl.search;

      url.searchParams.set("redirectTo", requestedPath);

      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Match all paths except static files
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
