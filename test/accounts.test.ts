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

test('an expired invitation does not create a membership', async () => {
  const suffix = unique('expired');
  const [tenant] = await db.insert(tenants).values({ slug: suffix, name: 'Test kiosco' }).returning();
  tenantIds.push(tenant.id);
  const email = `${suffix}@example.com`;
  const [invite] = await db
    .insert(invitations)
    .values({ tenantId: tenant.id, email, role: 'employee', expiresAt: new Date('2020-01-01T00:00:00Z') })
    .returning();

  const result = await resolveGoogleIdentity({ googleSub: suffix, email, name: 'Expired', imageUrl: null });
  userIds.push(result.user.id);

  const rows = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  assert.equal(rows.length, 0);
  assert.equal(result.invitation, null);
  const [after] = await db.select().from(invitations).where(eq(invitations.id, invite.id));
  assert.equal(after.acceptedAt, null);
});

test('a revoked invitation does not create a membership', async () => {
  const suffix = unique('revoked');
  const [tenant] = await db.insert(tenants).values({ slug: suffix, name: 'Test kiosco' }).returning();
  tenantIds.push(tenant.id);
  const email = `${suffix}@example.com`;
  const [invite] = await db
    .insert(invitations)
    .values({ tenantId: tenant.id, email, role: 'employee', revokedAt: new Date() })
    .returning();

  const result = await resolveGoogleIdentity({ googleSub: suffix, email, name: 'Revoked', imageUrl: null });
  userIds.push(result.user.id);

  const rows = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  assert.equal(rows.length, 0);
  assert.equal(result.invitation, null);
  const [after] = await db.select().from(invitations).where(eq(invitations.id, invite.id));
  assert.equal(after.acceptedAt, null);
});

test('invitation email matching is case-insensitive', async () => {
  const suffix = unique('mixedcase');
  const [tenant] = await db.insert(tenants).values({ slug: suffix, name: 'Test kiosco' }).returning();
  tenantIds.push(tenant.id);
  const email = `${suffix}@example.com`;
  await db.insert(invitations).values({ tenantId: tenant.id, email: email.toUpperCase(), role: 'employee' });

  const result = await resolveGoogleIdentity({ googleSub: suffix, email, name: 'Mixed', imageUrl: null });
  userIds.push(result.user.id);

  const rows = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenantId, tenant.id);
});

test('repeated Google sign-in is idempotent', async () => {
  const suffix = unique('idem');
  const email = `${suffix}@example.com`;
  const first = await resolveGoogleIdentity({ googleSub: suffix, email, name: 'A', imageUrl: null });
  userIds.push(first.user.id);
  const second = await resolveGoogleIdentity({ googleSub: suffix, email, name: 'B', imageUrl: null });

  assert.equal(second.user.id, first.user.id);
  const rows = await db.select().from(memberships).where(eq(memberships.userId, first.user.id));
  assert.equal(rows.length, 0);
});
