import 'dotenv/config';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { invitations, memberships, tenants, users } from '../db/schema';
import { resolveGoogleIdentity } from '../lib/accounts';

const tenantIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  for (const userId of userIds) {
    await db.delete(memberships).where(eq(memberships.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  for (const tenantId of tenantIds) {
    await db.delete(invitations).where(eq(invitations.tenantId, tenantId));
    await db.delete(memberships).where(eq(memberships.tenantId, tenantId));
    await db.delete(tenants).where(eq(tenants.id, tenantId));
  }
  tenantIds.length = 0;
  userIds.length = 0;
});

function unique(sub: string) {
  return `${sub}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test('a Google identity without invitation gets no membership (owner by default)', async () => {
  const googleSub = unique('owner');
  const result = await resolveGoogleIdentity({
    googleSub,
    email: `${googleSub}@example.com`,
    name: 'Owner',
    imageUrl: null,
  });
  userIds.push(result.user.id);

  const rows = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  assert.equal(rows.length, 0);
  assert.equal(result.invitation, null);
});

test('a pending invitation creates an employee membership and is marked accepted', async () => {
  const suffix = unique('employee');
  const [tenant] = await db
    .insert(tenants)
    .values({ slug: suffix, name: 'Test kiosco' })
    .returning();
  tenantIds.push(tenant.id);

  const email = `${suffix}@example.com`;
  const [invite] = await db
    .insert(invitations)
    .values({ tenantId: tenant.id, email, role: 'employee' })
    .returning();

  const result = await resolveGoogleIdentity({
    googleSub: suffix,
    email,
    name: 'Employee',
    imageUrl: null,
  });
  userIds.push(result.user.id);

  const rows = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, 'employee');
  assert.equal(rows[0].tenantId, tenant.id);

  const [accepted] = await db.select().from(invitations).where(eq(invitations.id, invite.id));
  assert.ok(accepted.acceptedAt);
});
