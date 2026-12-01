import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { resolveGoogleIdentity } from '@/lib/accounts';

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  callbacks: {
    async signIn({ account, user }) {
      return account?.provider === 'google' && Boolean(user.email);
    },
    async jwt({ token, user, account }) {
      if (user && account?.provider === 'google' && user.email) {
        const { user: record } = await resolveGoogleIdentity({
          googleSub: account.providerAccountId,
          email: user.email,
          name: user.name ?? null,
          imageUrl: user.image ?? null,
        });
        token.sub = record.id;
      }
      return token;
    },
  },
});
