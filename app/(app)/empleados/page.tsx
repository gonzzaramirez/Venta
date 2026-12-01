import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { inviteEmployee } from '@/app/actions/onboarding';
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
import { getAuthContext } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';

export const instant = false;

const roleLabel = { owner: 'Dueño', admin: 'Administrador', employee: 'Empleado' } as const;

export default async function EmployeesPage() {
  await connection();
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
            <CardDescription>Le mandás la invitación al email de Google.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={inviteEmployee} className="flex flex-col gap-4" resetOnSuccess>
              <Field label="Email" name="email" type="email" placeholder="empleado@gmail.com" required />
              <SelectField
                label="Rol"
                name="role"
                defaultValue="employee"
                options={[
                  { value: 'employee', label: 'Empleado' },
                  { value: 'admin', label: 'Administrador' },
                ]}
              />
              <Button type="submit">Enviar invitación</Button>
            </ActionForm>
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
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>
                        <p className="font-medium">{member.name ?? member.email}</p>
                        <p className="text-xs text-muted-foreground">{member.email}</p>
                      </TableCell>
                      <TableCell>{roleLabel[member.role]}</TableCell>
                      <TableCell>
                        <Badge variant={member.active ? 'secondary' : 'outline'}>
                          {member.active ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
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
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invited.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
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
                      return (
                        <TableRow key={invite.id}>
                          <TableCell>{invite.email}</TableCell>
                          <TableCell>{roleLabel[invite.role]}</TableCell>
                          <TableCell>
                            <Badge variant={status === 'Pendiente' ? 'secondary' : 'outline'}>{status}</Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{formatDate(invite.expiresAt)}</TableCell>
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


