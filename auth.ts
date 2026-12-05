import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import { resolveGoogleIdentity } from '@/lib/accounts';

/**
 * Development-only credentials login (S10/T8). Never enabled in real production.
 * Allowed in `next dev` (NODE_ENV !== 'production') or in local compiled dev containers
 * that explicitly set `APP_ENV=development` alongside `MOCK_AUTH=true`.
 */
export function isMockAuthEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (env.MOCK_AUTH !== 'true') return false;
  return env.NODE_ENV !== 'production' || env.APP_ENV === 'development';
}

const mockAuth = isMockAuthEnabled();

export function mockAuthorize(credentials: Record<string, unknown> | undefined) {
  const email = String(credentials?.email ?? '').trim().toLowerCase();
  if (!email.includes('@')) return null;
  return {
    id: `mock:${email}`,
    email,
    name: String(credentials?.name ?? '').trim() || null,
  };
}

const mockCredentials = Credentials({
  name: 'Mock',
  credentials: {
    email: { label: 'Email', type: 'email' },
    name: { label: 'Nombre', type: 'text' },
  },
  authorize: mockAuthorize,
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: mockAuth ? [mockCredentials] : [Google],
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  callbacks: {
    async signIn({ account, user }) {
      if (account?.provider === 'credentials') {
        // Defense in depth: credentials are only accepted in development mock mode.
        return mockAuth && Boolean(user.email);
      }
      return account?.provider === 'google' && Boolean(user.email);
    },
    async jwt({ token, user, account }) {
      if (!user || !user.email) return token;

      if (mockAuth && account?.provider === 'credentials') {
        const email = user.email.toLowerCase();
        const { user: record } = await resolveGoogleIdentity({
          googleSub: `mock:${email}`,
          email,
          name: user.name ?? null,
          imageUrl: user.image ?? null,
        });
        token.sub = record.id;
      } else if (account?.provider === 'google') {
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
