import { clientIp } from "@/lib/rate-limit";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";
import authConfig from "@/auth.config";
import { prisma } from "@/lib/prisma";
import { ensureBeginnerOnboarding } from "@/lib/beginner-onboarding";
import { checkCredentials } from "@/lib/auth/credentials";
import { passwordVersion } from "@/lib/auth/password";
import { getMaintenanceState } from "@/lib/maintenance";

// Aceita email OU nick do PTCG Live como identificador
const credentialsSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(8)
});

const providers = [
  Credentials({
    credentials: {
      identifier: { label: "Email ou nick do PTCG Live", type: "text" },
      password:   { label: "Senha", type: "password" }
    },
    async authorize(rawCredentials, request) {
      try {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const result = await checkCredentials(parsed.data.identifier, parsed.data.password, clientIp(request.headers));
        if (!result.user) return null;
        const { user } = result;

        if (getMaintenanceState().active && user.role !== Role.ADMIN && user.role !== Role.SUPER_ADMIN) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          status: user.status
        };
      } catch (err) {
        console.error("[Auth] authorize error:", err);
        return null; // retorna null em vez de 500
      }
    }
  })
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt"
  },
  providers,
  callbacks: {
    ...authConfig.callbacks,
    // Cargo, status e senha são conferidos no banco a cada leitura: suspender, rebaixar
    // ou trocar a senha derruba o JWT na hora. Se o banco falhar, a sessão não vale.
    async jwt({ token, user }) {
      const id = user?.id ?? token.sub;
      if (!id) return null;
      try {
        const current = await prisma.user.findUnique({
          where: { id },
          select: { role: true, status: true, passwordHash: true }
        });
        if (!current || current.status === UserStatus.SUSPENDED || current.status === UserStatus.REJECTED) return null;
        const version = passwordVersion(current.passwordHash);
        if (user) token.pv = version;
        else if (token.pv !== version) return null;
        token.role = current.role;
        token.status = current.status;
        return token;
      } catch (err) {
        console.error("[Auth] jwt callback error:", err);
        return null;
      }
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.role = (token.role as Role | undefined) ?? Role.PLAYER;
        session.user.status = (token.status as UserStatus | undefined) ?? UserStatus.PENDING_APPROVAL;
      }

      return session;
    },
    async signIn({ user }) {
      try {
        if (!user.email) return false;
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email.toLowerCase() },
          select: { status: true }
        });
        if (!dbUser) return true;
        return dbUser.status !== UserStatus.REJECTED && dbUser.status !== UserStatus.SUSPENDED;
      } catch (err) {
        console.error("[Auth] signIn callback error:", err);
        return true; // permite login se DB falhar temporariamente
      }
    }
  },
  events: {
    async createUser({ user }) {
      const displayName = user.name?.trim() || user.email?.split("@")[0] || "Jogador";

      const player = await prisma.player.create({
        data: { userId: user.id!, displayName }
      });

      // ── Starter pack para nova conta ──────────────────────────────────────
      const INITIAL_BALANCE = 500;

      await prisma.$transaction(async (tx) => {
        // 1. Carteira com 500 ZC
        const wallet = await tx.zikaCoinWallet.create({
          data: { playerId: player.id, balance: INITIAL_BALANCE, totalEarned: INITIAL_BALANCE }
        });
        await tx.zikaCoinTransaction.create({
          data: {
            walletId: wallet.id,
            type: "ADMIN_ADJUSTMENT",
            amount: INITIAL_BALANCE,
            balanceBefore: 0,
            balanceAfter: INITIAL_BALANCE,
            description: "Saldo inicial de boas-vindas à Liga Zikachu 🎉"
          }
        });

        // 2. 3 Ovos Raros + 1 Ovo Comum
        await tx.mascotEgg.createMany({
          data: [
            { playerId: player.id, type: "RARE",   origin: "Presente de boas-vindas" },
            { playerId: player.id, type: "RARE",   origin: "Presente de boas-vindas" },
            { playerId: player.id, type: "RARE",   origin: "Presente de boas-vindas" },
            { playerId: player.id, type: "COMMON", origin: "Presente de boas-vindas" },
          ]
        });

        // 3. 5 Comidas + 3 Doces
        await tx.mascotFoodItem.createMany({
          data: [
            { playerId: player.id, type: "FOOD",  quantity: 5 },
            { playerId: player.id, type: "SWEET", quantity: 3 },
          ]
        });

        await ensureBeginnerOnboarding(player.id, tx);
      });
    }
  }
});
