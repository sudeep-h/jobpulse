import { PrismaAdapter } from "@auth/prisma-adapter";
import type { PrismaClient } from "@prisma/client";
import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

/**
 * Lazy PrismaClient proxy so importing `@/auth` during Next.js build-time static
 * module evaluation never eagerly triggers DATABASE_URL validation.
 */
const lazyPrisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(lazyPrisma),
  events: {
    async createUser({ user }) {
      if (!user.id) return;
      try {
        const prisma = getPrisma();
        await prisma.userProfile.upsert({
          where: { userId: user.id },
          update: {},
          create: {
            userId: user.id,
            preferredLocations: [],
            preferredWorkModes: [],
            targetRoles: [],
          },
        });
        logger.info("Initialized default UserProfile for new user", {
          userId: user.id,
        });
      } catch (error) {
        logger.error("Failed to initialize UserProfile on user creation", {
          userId: user.id,
          err: error,
        });
      }
    },
  },
});
