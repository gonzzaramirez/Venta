import { desc, eq } from 'drizzle-orm';
import { connection } from 'next/server';
import { inviteEmployee } from '@/app/actions/onboarding';
import { revokeInvitation, toggleMemberActive, updateMemberRole } from '@/app/actions/team';
import { ActionForm } from '@/components/ui/action-form';
import { SelectField } from '@/components/forms/select-field';
import { TextField as Field } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { invitations, memberships, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';
import { canManageMemberRole, type MemberRole } from '@/lib/permissions';

export const instant = false;

const roleLabel = { owner: 'Dueño', admin: 'Administrador', employee: 'Empleado' } as const;

function isPendingInvite(invite: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}) {
  return !invite.acceptedAt && !invite.revokedAt && invite.expiresAt >= new Date();
}

export default async function EmployeesPage() {
  await connection();
  const ctx = await requirePageContext('team:manage');
  const tenantId = ctx.tenantId;
  const isOwner = ctx.role === 'owner';

  const members = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: memberships.id,
        userId: memberships.userId,
        role: memberships.role,
        active: memberships.active,
        name: users.name,
        email: users.email,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.tenantId, tenantId))
      .orderBy(desc(memberships.createdAt)),
  );

  const invited = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(invitations)
      .where(eq(invitations.tenantId, tenantId))
      .orderBy(desc(invitations.createdAt)),
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Equipo"
        description="Quién puede vender y quién administra el comercio."
        actions={
          <Badge variant="secondary">
            {members.length} {members.length === 1 ? 'persona' : 'personas'}
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Invitar a alguien</CardTitle>
            <CardDescription>
              La persona entra con su cuenta de Google usando este email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={inviteEmployee} className="flex flex-col gap-4" resetOnSuccess>
              <input name="returnTo" type="hidden" value="/empleados" />
              <Field label="Email" name="email" type="email" placeholder="empleado@gmail.com" required />
              <SelectField
                label="Rol"
                name="role"
                defaultValue="employee"
                options={
                  isOwner
                    ? [
                        { value: 'employee', label: 'Empleado' },
                        { value: 'admin', label: 'Administrador' },
                      ]
                    : [{ value: 'employee', label: 'Empleado' }]
                }
              />
              <Button type="submit">Crear invitación</Button>
            </ActionForm>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Miembros</CardTitle>
              <CardDescription>
                Personas que ya entraron al comercio. Los cambios de acceso se aplican al instante.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Persona</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => {
                    const memberRole = member.role as MemberRole;
                    const isSelf = member.userId === ctx.user.id;
                    const canManage = !isSelf && canManageMemberRole(ctx.role, memberRole);
                    const canChangeRole =
                      !isSelf && isOwner && memberRole !== 'owner' && member.userId !== ctx.user.id;
                    return (
                      <TableRow key={member.id}>
                        <TableCell>
                          <p className="font-medium">
                            {member.name ?? member.email}
                            {isSelf ? (
                              <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                                (vos)
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">{member.email}</p>
                        </TableCell>
                        <TableCell>
                          {canChangeRole ? (
                            <ActionForm
                              action={updateMemberRole}
                              className="flex items-center gap-1.5"
                              key={`${member.id}-${member.role}`}
                              silent
                            >
                              <input name="id" type="hidden" value={member.id} />
                              <select
                                aria-label={`Rol de ${member.name ?? member.email}`}
                                className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px]"
                                defaultValue={memberRole}
                                name="role"
                              >
                                <option value="employee">Empleado</option>
                                <option value="admin">Administrador</option>
                              </select>
                              <Button size="xs" type="submit" variant="outline">
                                Guardar
                              </Button>
                            </ActionForm>
                          ) : (
                            roleLabel[memberRole]
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={member.active ? 'secondary' : 'outline'}>
                            {member.active ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {canManage ? (
                            <ActionForm action={toggleMemberActive} className="inline-flex" silent>
                              <input name="id" type="hidden" value={member.id} />
                              <Button
                                size="xs"
                                type="submit"
                                variant={member.active ? 'outline' : 'default'}
                              >
                                {member.active ? 'Desactivar' : 'Reactivar'}
                              </Button>
                            </ActionForm>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invitaciones</CardTitle>
              <CardDescription>
                Pendientes, aceptadas y revocadas. La invitación se acepta cuando la persona entra
                con su cuenta de Google usando ese email.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Vence</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invited.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                        Todavía no invitaste a nadie.
                      </TableCell>
                    </TableRow>
                  ) : (
                    invited.map((invite) => {
                      const status = invite.acceptedAt
                        ? 'Aceptada'
                        : invite.revokedAt
                          ? 'Revocada'
                          : invite.expiresAt < new Date()
                            ? 'Vencida'
                            : 'Pendiente';
                      const canRevoke =
                        isPendingInvite(invite) &&
                        canManageMemberRole(ctx.role, invite.role as MemberRole);
                      return (
                        <TableRow key={invite.id}>
                          <TableCell>{invite.email}</TableCell>
                          <TableCell>{roleLabel[invite.role as MemberRole] ?? invite.role}</TableCell>
                          <TableCell>
                            <Badge variant={status === 'Pendiente' ? 'secondary' : 'outline'}>
                              {status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDate(invite.expiresAt, ctx.timezone)}
                          </TableCell>
                          <TableCell className="text-right">
                            {canRevoke ? (
                              <ActionForm action={revokeInvitation} className="inline-flex" silent>
                                <input name="id" type="hidden" value={invite.id} />
                                <Button size="xs" type="submit" variant="outline">
                                  Revocar
                                </Button>
                              </ActionForm>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
