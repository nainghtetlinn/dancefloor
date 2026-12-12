import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let GET: typeof import("./route")["GET"];
let POST: typeof import("./route")["POST"];
let PUT: typeof import("./route")["PUT"];
let PATCH: typeof import("./route")["PATCH"];
let DELETE: typeof import("./route")["DELETE"];

function makeContext(path: string[]) {
  return { params: Promise.resolve({ path }) };
}

function spyOnFetch() {
  const spy = { called: false };
  mock.method(globalThis, "fetch", async () => {
    spy.called = true;
    return new Response(null, { status: 200 });
  });
  return spy;
}

before(async () => {
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ GET, POST, PUT, PATCH, DELETE } = await import("./route"));
});

afterEach(() => {
  mock.restoreAll();
});

test("POST /api/auth/sign-up/email rejects sign-up with 403 without proxying", async () => {
  const fetchSpy = spyOnFetch();

  const request = new Request("http://localhost/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Visitor",
      email: "visitor@example.com",
      password: "password123",
    }),
  });

  const response = await POST(request, makeContext(["sign-up", "email"]));
  assert.equal(response.status, 403);
  assert.equal(fetchSpy.called, false);

  const body = (await response.json()) as { error: string };
  assert.equal(body.error, "Sign-up is disabled");
});

test("all HTTP methods on /api/auth/sign-up/* reject with 403", async () => {
  const fetchSpy = spyOnFetch();

  const methods = [
    { name: "GET", handler: GET, path: ["sign-up"] },
    { name: "POST", handler: POST, path: ["sign-up"] },
    { name: "PUT", handler: PUT, path: ["Sign-Up", "email"] },
    { name: "PATCH", handler: PATCH, path: ["sign-up", "social"] },
    { name: "DELETE", handler: DELETE, path: ["sign-up", "email"] },
  ] as const;

  for (const { name, handler, path } of methods) {
    const request = new Request(`http://localhost/api/auth/${path.join("/")}`, {
      method: name,
    });
    const response = await handler(request, makeContext([...path]));
    assert.equal(response.status, 403, `Expected ${name} to return 403`);
  }

  assert.equal(fetchSpy.called, false);
});

test("non-sign-up auth requests proxy to Neon Auth handler", async () => {
  let proxiedUrl = "";
  mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    proxiedUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    return new Response(JSON.stringify({ session: null, user: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const request = new Request("http://localhost/api/auth/get-session", {
    method: "GET",
  });

  const response = await GET(request, makeContext(["get-session"]));
  assert.equal(response.status, 200);
  assert.match(proxiedUrl, /\/get-session/);
});
