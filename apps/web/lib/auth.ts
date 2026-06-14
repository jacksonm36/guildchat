import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { headers } from "next/headers";
import { clientMetaFromHeaders } from "@repo/server";
import { checkRateLimit, loginSchema } from "@repo/shared";
import { authConfig } from "./auth.config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const emailKey = `login:${parsed.data.email.toLowerCase()}`;
        const limit = checkRateLimit(emailKey, 5, 60_000);
        if (!limit.allowed) return null;

        const { authenticateUser } = await import("@repo/server/auth-service");
        const user = await authenticateUser(
          parsed.data.email,
          parsed.data.password,
        );
        if (!user) return null;

        return {
          id: user.id,
          name: user.username,
          email: user.email,
          isAdmin: user.isAdmin,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const { createAuthSession } = await import("@repo/server");
        const meta = clientMetaFromHeaders(await headers());
        const authSession = await createAuthSession(user.id!, meta);
        token.sub = user.id;
        token.username = user.name;
        token.isAdmin = (user as { isAdmin?: boolean }).isAdmin ?? false;
        token.sid = authSession.id;
        delete token.revoked;
        return token;
      }

      if (token.sub && !token.sid && !token.revoked) {
        const { createAuthSession } = await import("@repo/server");
        const meta = clientMetaFromHeaders(await headers());
        const authSession = await createAuthSession(token.sub as string, meta);
        token.sid = authSession.id;
        return token;
      }

      if (token.sid && token.sub) {
        const { isAuthSessionValid } = await import("@repo/server");
        const valid = await isAuthSessionValid(
          token.sid as string,
          token.sub as string,
        );
        if (!valid) token.revoked = true;
      }

      return token;
    },
    async session({ session, token }) {
      if (token.revoked || !token.sub || !token.sid) {
        return { ...session, expires: "1970-01-01T00:00:00.000Z" };
      }

      if (session.user) {
        session.user.id = token.sub;
        session.user.name = (token.username as string) ?? session.user.name;
        session.user.isAdmin = (token.isAdmin as boolean) ?? false;
        session.user.authSessionId = token.sid as string;
      }

      return session;
    },
  },
});
