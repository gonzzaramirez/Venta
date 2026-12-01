import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { inviteEmployee } from '@/app/actions/onboarding';
import { TextField as Field } from '@/components/forms/text-field';
import { Nav } from '@/components/nav';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import {
  HaloCard,
  HaloCardContent,
  HaloCardHeader,
  HaloCardTitle,
} from '@/components/ui/halo-card';
import { withTenant } from '@/db';
import { invitations, memberships, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

const roleLabels: Record<string, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  employee: 'Empleado',
};

function invitationStatus(invite: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}) {
  if (invite.acceptedAt) return 'Aceptada';
  if (invite.revokedAt) return 'Revocada';
  if (invite.expiresAt.getTime() < Date.now()) return 'Vencida';
  return 'Pendiente';
}

export default async function EmployeesPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const members = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: memberships.id,
        role: memberships.role,
        active: memberships.active,
        email: users.email,
        name: users.name,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.tenantId, tenantId))
      .orderBy(desc(memberships.createdAt)),
  );

  const invites = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(invitations)
      .where(eq(invitations.tenantId, tenantId))
      .orderBy(desc(invitations.createdAt)),
  );

  return (
    <main className="min-h-screen bg-background px-6 py-12 text-foreground">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <h1 className="text-2xl font-semibold tracking-tight">Empleados</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Invitá por Gmail a quienes van a vender en tu comercio.
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
          <HaloCard>
            <HaloCardHeader>
              <HaloCardTitle>Invitar empleado</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              <form action={inviteEmployee} className="flex flex-col gap-5">
                <Field
                  label="Email de Gmail"
                  name="email"
                  type="email"
                  placeholder="empleado@gmail.com"
                  required
                />
                <label className="flex flex-col gap-2 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Rol</span>
                  <select
                    name="role"
                    defaultValue="employee"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                  >
                    <option value="employee">Empleado</option>
                    <option value="admin">Administrador</option>
                  </select>
                </label>
                <HaloButton type="submit">Enviar invitación</HaloButton>
              </form>
            </HaloCardContent>
          </HaloCard>

          <div className="flex flex-col gap-8">
            <HaloCard>
              <HaloCardHeader>
                <HaloCardTitle>Equipo ({members.length})</HaloCardTitle>
              </HaloCardHeader>
              <HaloCardContent>
                {members.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Todavía no hay empleados en tu comercio.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {members.map((member) => (
                      <li key={member.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{member.name ?? member.email}</p>
                          <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <HaloBadge variant="secondary">
                            {roleLabels[member.role] ?? member.role}
                          </HaloBadge>
                          {!member.active && (
                            <HaloBadge variant="outline">Inactivo</HaloBadge>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </HaloCardContent>
            </HaloCard>

            <HaloCard>
              <HaloCardHeader>
                <HaloCardTitle>Invitaciones ({invites.length})</HaloCardTitle>
              </HaloCardHeader>
              <HaloCardContent>
                {invites.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Todavía no enviaste invitaciones.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {invites.map((invite) => (
                      <li key={invite.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{invite.email}</p>
                          <p className="text-xs text-muted-foreground">
                            {roleLabels[invite.role] ?? invite.role}
                          </p>
                        </div>
                        <HaloBadge variant="secondary">
                          {invitationStatus(invite)}
                        </HaloBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </HaloCardContent>
            </HaloCard>
          </div>
        </div>
      </div>
    </main>
  );
}
