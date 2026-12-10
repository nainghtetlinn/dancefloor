import { auth } from "@/lib/auth/server";

const authHandlers = auth.handler();

type AuthRouteContext = {
  params: Promise<{ path: string[] }>;
};

function isSignUpPath(segments: string[]): boolean {
  return segments[0]?.toLowerCase() === "sign-up";
}

export async function GET(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpPath(path)) {
    return Response.json({ error: "Sign-up is disabled" }, { status: 403 });
  }
  return authHandlers.GET(request, context);
}

export async function POST(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpPath(path)) {
    return Response.json({ error: "Sign-up is disabled" }, { status: 403 });
  }
  return authHandlers.POST(request, context);
}

export async function PUT(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpPath(path)) {
    return Response.json({ error: "Sign-up is disabled" }, { status: 403 });
  }
  return authHandlers.PUT(request, context);
}

export async function PATCH(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpPath(path)) {
    return Response.json({ error: "Sign-up is disabled" }, { status: 403 });
  }
  return authHandlers.PATCH(request, context);
}

export async function DELETE(request: Request, context: AuthRouteContext) {
  const { path } = await context.params;
  if (isSignUpPath(path)) {
    return Response.json({ error: "Sign-up is disabled" }, { status: 403 });
  }
  return authHandlers.DELETE(request, context);
}
