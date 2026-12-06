import { desc, eq } from 'drizzle-orm';
import { connection } from 'next/server';
import { inviteEmployee } from '@/app/actions/onboarding';
import { revokeInvitation, toggleMemberActive, updateMemberRole } from '@/app/actions/team';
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

const roleLabel: Record<MemberRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  employee: 'Empleado',
};

export default async function EmployeesPage() {
  await connection();
  const ctx = await requirePageContext('team:manage');
  const tenantId = ctx.tenantId;

  const [members, invited] = await Promise.all([
    withTenant(tenantId, (tx) =>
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
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(invitations)
        .where(eq(invitations.tenantId, tenantId))
        .orderBy(desc(invitations.createdAt)),
    ),
  ]);

  const inviteRoleOptions =
    ctx.role === 'owner'
      ? [
          { value: 'employee', label: 'Empleado' },
          { value: 'admin', label: 'Administrador' },
        ]
      : [{ value: 'employee', label: 'Empleado' }];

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
            <CardDescription>Le mandás la invitación al email de Google.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={inviteEmployee} className="flex flex-col gap-4">
              <input type="hidden" name="returnTo" value="/empleados" />
              <Field
                label="Email"
                name="email"
                type="email"
                placeholder="empleado@gmail.com"
                required
              />
              <SelectField
                label="Rol"
                name="role"
                defaultValue="employee"
                options={inviteRoleOptions}
              />
              <Button type="submit">Enviar invitación</Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Miembros</CardTitle>
              <CardDescription>Personas que ya entraron al comercio.</CardDescription>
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
                    const targetRole = member.role as MemberRole;
                    const isSelf = member.userId === ctx.user.id;
                    const canManage = !isSelf && canManageMemberRole(ctx.role, targetRole);
                    const nextRole: MemberRole = targetRole === 'admin' ? 'employee' : 'admin';
                    const canChangeRole =
                      !isSelf && canManageMemberRole(ctx.role, targetRole, nextRole);

                    return (
                      <TableRow key={member.id}>
                        <TableCell>
                          <p className="font-medium">
                            {member.name ?? member.email}
                            {isSelf ? (
                              <span className="ml-1.5 text-xs text-muted-foreground">(vos)</span>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">{member.email}</p>
                        </TableCell>
                        <TableCell>{roleLabel[targetRole]}</TableCell>
                        <TableCell>
                          <Badge variant={member.active ? 'secondary' : 'outline'}>
                            {member.active ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {canManage ? (
                            <div className="inline-flex items-center justify-end gap-2">
                              {canChangeRole ? (
                                <form action={updateMemberRole}>
                                  <input name="id" type="hidden" value={member.id} />
                                  <input name="role" type="hidden" value={nextRole} />
                                  <Button size="xs" type="submit" variant="outline">
                                    {nextRole === 'admin' ? 'Hacer admin' : 'Pasar a empleado'}
                                  </Button>
                                </form>
                              ) : null}
                              <form action={toggleMemberActive}>
                                <input name="id" type="hidden" value={member.id} />
                                <Button
                                  size="xs"
                                  type="submit"
                                  variant={member.active ? 'ghost' : 'secondary'}
                                >
                                  {member.active ? 'Desactivar' : 'Reactivar'}
                                </Button>
                              </form>
                            </div>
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
              <CardDescription>Pendientes y ya aceptadas.</CardDescription>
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
                      const inviteRole = invite.role as MemberRole;
                      const isPending =
                        !invite.acceptedAt && !invite.revokedAt && invite.expiresAt >= new Date();
                      const status = invite.acceptedAt
                        ? 'Aceptada'
                        : invite.revokedAt
                          ? 'Revocada'
                          : invite.expiresAt < new Date()
                            ? 'Vencida'
                            : 'Pendiente';
                      const canRevoke = isPending && canManageMemberRole(ctx.role, inviteRole);

                      return (
                        <TableRow key={invite.id}>
                          <TableCell>{invite.email}</TableCell>
                          <TableCell>{roleLabel[inviteRole]}</TableCell>
                          <TableCell>
                            <Badge variant={status === 'Pendiente' ? 'secondary' : 'outline'}>
                              {status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDate(invite.expiresAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            {canRevoke ? (
                              <form action={revokeInvitation}>
                                <input name="id" type="hidden" value={invite.id} />
                                <Button size="xs" type="submit" variant="ghost">
                                  Revocar
                                </Button>
                              </form>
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
