import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { invitations, memberships, users } from '@/db/schema';

type GoogleIdentity = {
  googleSub: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
};

/**
 * Upserts the Google identity and accepts a pending invitation by email.
 * An identity without an invitation keeps no membership: it is an owner (S6).
 */
export async function resolveGoogleIdentity(identity: GoogleIdentity) {
  const email = identity.email.toLowerCase();
  const [user] = await db
    .insert(users)
    .values({
      googleSub: identity.googleSub,
      email,
      name: identity.name,
      imageUrl: identity.imageUrl,
    })
    .onConflictDoUpdate({
      target: users.googleSub,
      set: { email, name: identity.name, imageUrl: identity.imageUrl },
    })
    .returning();

  const [invite] = await db
    .select()
    .from(invitations)
    .where(
      and(
        sql`lower(${invitations.email}) = ${email}`,
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (invite) {
    const [existing] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.tenantId, invite.tenantId), eq(memberships.userId, user.id)))
      .limit(1);

    if (!existing) {
      await db.insert(memberships).values({
        tenantId: invite.tenantId,
        userId: user.id,
        role: invite.role,
      });
    }
    await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
  }

  return { user, invitation: invite ?? null };
}
