'use server';

import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, invitations, memberships } from '@/db/schema';
import type { ActionResult } from '@/lib/action-result';
import { requireActionContext } from '@/lib/auth-context';
import { userFacingErrorMessage } from '@/lib/error-message';
import { canManageMemberRole, type MemberRole } from '@/lib/permissions';
import { isRedirectError } from '@/lib/router-errors';

function readId(formData: FormData, label: string) {
  const value = String(formData.get('id') ?? '').trim();
  if (!value) throw new Error(`${label} inválido`);
  return value;
}

export async function revokeInvitation(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('team:manage');
    const id = readId(formData, 'La invitación');

    await withTenant(ctx.tenantId, async (tx) => {
      const [invite] = await tx
        .select()
        .from(invitations)
        .where(
          and(
            eq(invitations.id, id),
            eq(invitations.tenantId, ctx.tenantId),
            isNull(invitations.acceptedAt),
            isNull(invitations.revokedAt),
          ),
        )
        .limit(1);

      if (!invite) throw new Error('Invitación no encontrada o ya procesada');
      if (!canManageMemberRole(ctx.role, invite.role as MemberRole)) {
        throw new Error('No tenés permisos para revocar esta invitación');
      }

      await tx
        .update(invitations)
        .set({ revokedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(invitations.id, id), eq(invitations.tenantId, ctx.tenantId)));

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'team.invitation_revoked',
        entity: 'invitation',
        entityId: id,
        metadata: { email: invite.email, role: invite.role },
      });
    });

    revalidatePath('/empleados');
    return { ok: true, title: 'Invitación revocada' };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo revocar la invitación',
      description: userFacingErrorMessage(error, 'Intentá de nuevo.'),
    };
  }
}

export async function toggleMemberActive(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('team:manage');
    const id = readId(formData, 'El miembro');
    let nextActive = false;

    await withTenant(ctx.tenantId, async (tx) => {
      const [member] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.id, id), eq(memberships.tenantId, ctx.tenantId)))
        .limit(1);

      if (!member) throw new Error('Miembro no encontrado');
      if (member.userId === ctx.user.id) {
        throw new Error('No podés desactivar tu propia cuenta');
      }
      if (!canManageMemberRole(ctx.role, member.role as MemberRole)) {
        throw new Error('No tenés permisos para modificar a este miembro');
      }

      nextActive = !member.active;
      await tx
        .update(memberships)
        .set({ active: nextActive, updatedAt: new Date() })
        .where(and(eq(memberships.id, id), eq(memberships.tenantId, ctx.tenantId)));

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: nextActive ? 'team.member_activated' : 'team.member_deactivated',
        entity: 'membership',
        entityId: id,
        metadata: { targetUserId: member.userId, role: member.role, active: nextActive },
      });
    });

    revalidatePath('/empleados');
    return {
      ok: true,
      title: nextActive ? 'Miembro reactivado' : 'Miembro desactivado',
      description: nextActive
        ? 'Ya puede volver a entrar al comercio.'
        : 'Ya no puede entrar al comercio, pero su historial se conserva.',
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo actualizar al miembro',
      description: userFacingErrorMessage(error, 'Intentá de nuevo.'),
    };
  }
}

export async function updateMemberRole(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('team:manage');
    const id = readId(formData, 'El miembro');
    const nextRoleRaw = String(formData.get('role') ?? '').trim();
    const nextRole: MemberRole = nextRoleRaw === 'admin' ? 'admin' : 'employee';

    await withTenant(ctx.tenantId, async (tx) => {
      const [member] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.id, id), eq(memberships.tenantId, ctx.tenantId)))
        .limit(1);

      if (!member) throw new Error('Miembro no encontrado');
      if (member.userId === ctx.user.id) {
        throw new Error('No podés cambiar tu propio rol');
      }
      if (!canManageMemberRole(ctx.role, member.role as MemberRole, nextRole)) {
        throw new Error('Solo el dueño puede asignar o modificar administradores');
      }
      if (member.role === nextRole) return;

      await tx
        .update(memberships)
        .set({ role: nextRole, updatedAt: new Date() })
        .where(and(eq(memberships.id, id), eq(memberships.tenantId, ctx.tenantId)));

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'team.role_updated',
        entity: 'membership',
        entityId: id,
        metadata: { targetUserId: member.userId, previousRole: member.role, role: nextRole },
      });
    });

    revalidatePath('/empleados');
    return {
      ok: true,
      title: 'Rol actualizado',
      description: `El miembro ahora es ${nextRole === 'admin' ? 'administrador' : 'empleado'}.`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo actualizar el rol',
      description: userFacingErrorMessage(error, 'Intentá de nuevo.'),
    };
  }
}
