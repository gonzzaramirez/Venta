import 'server-only';
import { cache } from 'react';
import { and, eq, isNull } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/db';
import { memberships, tenants, users } from '@/db/schema';
import { hasPermission, type MemberRole, type Permission } from '@/lib/permissions';
import { DEFAULT_TIMEZONE, normalizeTimezone } from '@/lib/timezone';

export const ACTIVE_TENANT_COOKIE = 'venta_tenant_id';

export type TenantSummary = {
  id: string;
  name: string;
  role: MemberRole;
  timezone: string;
  onboardingStep: (typeof tenants.$inferSelect)['onboardingStep'];
};

export type AuthContext = {
  user: typeof users.$inferSelect;
  memberships: Array<typeof memberships.$inferSelect>;
  tenants: TenantSummary[];
  role: MemberRole;
  tenantId: string | null;
  tenant: TenantSummary | null;
  timezone: string;
};

export type TenantAuthContext = AuthContext & {
  tenantId: string;
  tenant: TenantSummary;
};

/**
 * Resolves the signed-in identity and its active tenant memberships.
 * Cached per request with React.cache() so layout and page share a single lookup.
 * A Google identity with no membership is treated as an owner (S6).
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) return null;

  const rows = await db
    .select({
      membership: memberships,
      tenantId: tenants.id,
      tenantName: tenants.name,
      tenantTimezone: tenants.timezone,
      onboardingStep: tenants.onboardingStep,
    })
    .from(memberships)
    .innerJoin(tenants, and(eq(memberships.tenantId, tenants.id), isNull(tenants.deletedAt)))
    .where(and(eq(memberships.userId, user.id), eq(memberships.active, true)));

  const tenantSummaries: TenantSummary[] = rows.map((row) => ({
    id: row.tenantId,
    name: row.tenantName,
    role: row.membership.role as MemberRole,
    timezone: normalizeTimezone(row.tenantTimezone),
    onboardingStep: row.onboardingStep,
  }));

  let activeTenant: TenantSummary | null = tenantSummaries[0] ?? null;
  if (tenantSummaries.length > 1) {
    try {
      const cookieStore = await cookies();
      const preferred = cookieStore.get(ACTIVE_TENANT_COOKIE)?.value;
      const match = tenantSummaries.find((t) => t.id === preferred);
      if (match) activeTenant = match;
    } catch {
      // cookies() may be unavailable outside a Next.js request (e.g. unit tests).
    }
  }

  return {
    user,
    memberships: rows.map((r) => r.membership),
    tenants: tenantSummaries,
    role: activeTenant?.role ?? 'owner',
    tenantId: activeTenant?.id ?? null,
    tenant: activeTenant,
    timezone: activeTenant?.timezone ?? DEFAULT_TIMEZONE,
  };
});

/**
 * Authorizes a Server Component page. Redirects to /login, /onboarding, or / when lacking permission.
 */
export async function requirePageContext(permission?: Permission): Promise<TenantAuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId || !ctx.tenant) redirect('/onboarding');
  if (permission && !hasPermission(ctx.role, permission)) {
    redirect('/');
  }
  return ctx as TenantAuthContext;
}

/**
 * Authorizes a Server Action. Throws an explicit error when unauthenticated or unauthorized.
 */
export async function requireActionContext(permission?: Permission): Promise<TenantAuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new Error('Tu sesión venció. Volvé a iniciar sesión.');
  }
  if (!ctx.tenantId || !ctx.tenant) {
    redirect('/onboarding');
  }
  if (permission && !hasPermission(ctx.role, permission)) {
    throw new Error('No tenés permisos para realizar esta acción.');
  }
  return ctx as TenantAuthContext;
}
