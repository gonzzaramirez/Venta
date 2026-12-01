import 'server-only';
import { and, eq } from 'drizzle-orm';
import { auth } from '@/auth';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';

/**
 * Resolves the signed-in identity and its tenant memberships.
 * A Google identity with no membership is treated as an owner (S6).
 */
export async function getAuthContext() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) return null;

  const tenantMemberships = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.active, true)));

  return {
    user,
    memberships: tenantMemberships,
    role: (tenantMemberships[0]?.role ?? 'owner') as 'owner' | 'admin' | 'employee',
    tenantId: tenantMemberships[0]?.tenantId ?? null,
  };
}
