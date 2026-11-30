import { createNeonAuth } from "@neon/auth/next/server";

type UserRole = "admin" | "user";

type AdminListUsersResult = {
  data: {
    users: Array<{
      id: string;
      name?: string | null;
      email?: string | null;
      role?: UserRole | null;
    }>;
    total: number;
  } | null;
  error: {
    message: string;
    status: number;
    statusText: string;
    code: string;
  } | null;
};

type BaseNeonAuth = ReturnType<typeof createNeonAuth>;

type WithUserRole<T> = T extends { data: infer D }
  ? Omit<T, "data"> & {
      data: D extends { user: infer U }
        ? Omit<D, "user"> & { user: U & { role?: UserRole | null } }
        : D;
    }
  : T;

type NeonAuthWithAdmin = Omit<BaseNeonAuth, "getSession"> & {
  getSession: (
    ...args: Parameters<BaseNeonAuth["getSession"]>
  ) => Promise<WithUserRole<Awaited<ReturnType<BaseNeonAuth["getSession"]>>>>;
  admin: {
    listUsers: (args?: {
      query?: {
        limit?: number;
        offset?: number;
      };
    }) => Promise<AdminListUsersResult>;
  };
};

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: {
    secret: process.env.NEON_AUTH_COOKIE_SECRET!,
    // sessionDataTtl: 300, // optional session_data cache TTL in seconds (default: 300)
  },
  // logLevel: 'silent', // disable Managed Better Auth logging
  // logLevel: 'debug',  // verbose proxy/upstream logging
}) as NeonAuthWithAdmin;
