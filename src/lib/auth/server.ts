import { createNeonAuth } from "@neon/auth/next/server";

type AdminListUsersResult = {
  data: {
    users: Array<{
      id: string;
      name?: string | null;
      email?: string | null;
      role?: string | null;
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

type NeonAuthWithAdmin = ReturnType<typeof createNeonAuth> & {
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
