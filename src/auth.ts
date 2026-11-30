import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit } from "@/server/rate-limit";
import { logger } from "@/lib/logger";

class RateLimited extends CredentialsSignin {
  override code = "rate_limited";
}

const credentialsSchema = z.object({
  email: z
    .string()
    .email()
    .max(254)
    .transform((e) => e.toLowerCase().trim()),
  password: z.string().min(1).max(200),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: 60 * 60 * 10 },
  pages: { signIn: "/login" },
  logger: {
    // A session cookie that can't be decrypted (stale, or signed with a different AUTH_SECRET,
    // e.g. another app on localhost) just means "signed out" — don't report it as an error.
    error(error) {
      if ((error as { type?: string }).type === "JWTSessionError") {
        logger.debug({ err: error.message }, "ignored undecryptable session cookie");
        return;
      }
      logger.error({ err: error }, "auth error");
    },
    warn(code) {
      logger.warn({ code }, "auth warning");
    },
  },
  providers: [
    Credentials({
      credentials: { email: { label: "Email" }, password: { label: "Password", type: "password" } },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;
        if (!(await rateLimit(`login:${email}`, 10, 15 * 60))) throw new RateLimited();
        const user = await db.user.findUnique({ where: { email } });
        // Constant-ish time: always run a bcrypt comparison.
        const ok = await bcrypt.compare(
          password,
          user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv",
        );
        if (!user || !ok || !user.isActive) {
          logger.warn({ email }, "login failed");
          return null;
        }
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      return session;
    },
  },
});
