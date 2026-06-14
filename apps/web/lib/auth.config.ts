import type { NextAuthConfig } from "next-auth";

export const authConfig = {
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: {
    signIn: "/login",
  },
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-authjs.session-token"
          : "authjs.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  providers: [],
  callbacks: {
    /** Edge-safe — no DB/Node imports (used by middleware). */
    async jwt({ token }) {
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
} satisfies NextAuthConfig;
