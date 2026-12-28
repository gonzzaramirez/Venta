export type MemberRole = 'owner' | 'admin' | 'employee';

export type Permission =
  | 'sales:create'
  | 'sales:view'
  | 'sales:cancel'
  | 'cash:operate'
  | 'cash:view_expected'
  | 'cash:reconcile'
  | 'catalog:view'
  | 'catalog:view_costs'
  | 'catalog:manage'
  | 'suppliers:manage'
  | 'reports:view'
  | 'activity:view'
  | 'team:manage'
  | 'fiscal:manage'
  | 'integrations:manage';

const ROLE_PERMISSIONS: Record<MemberRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    'sales:create',
    'sales:view',
    'sales:cancel',
    'cash:operate',
    'cash:view_expected',
    'cash:reconcile',
    'catalog:view',
    'catalog:view_costs',
    'catalog:manage',
    'suppliers:manage',
    'reports:view',
    'activity:view',
    'team:manage',
    'fiscal:manage',
    'integrations:manage',
  ]),
  admin: new Set<Permission>([
    'sales:create',
    'sales:view',
    'sales:cancel',
    'cash:operate',
    'cash:view_expected',
    'cash:reconcile',
    'catalog:view',
    'catalog:view_costs',
    'catalog:manage',
    'suppliers:manage',
    'reports:view',
    'activity:view',
    'team:manage',
  ]),
  employee: new Set<Permission>([
    'sales:create',
    'sales:view',
    'cash:operate',
    'catalog:view',
  ]),
};

const ROUTE_PERMISSIONS: Record<string, Permission> = {
  '/': 'sales:view',
  '/ventas': 'sales:create',
  '/ventas/historial': 'sales:view',
  '/caja': 'cash:operate',
  '/productos': 'catalog:view',
  '/precios': 'catalog:manage',
  '/proveedores': 'suppliers:manage',
  '/compras': 'suppliers:manage',
  '/gastos': 'reports:view',
  '/facturacion': 'reports:view',
  '/integraciones': 'integrations:manage',
  '/reportes': 'reports:view',
  '/actividad': 'activity:view',
  '/empleados': 'team:manage',
};

export function hasPermission(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function canAccessRoute(role: MemberRole, href: string): boolean {
  const permission = ROUTE_PERMISSIONS[href];
  if (!permission) return true;
  return hasPermission(role, permission);
}

/**
 * Checks whether an actor can invite, toggle, or change the role of a target member.
 * Only owners can manage admins or assign the admin role; owners cannot be demoted or disabled.
 */
export function canManageMemberRole(
  actorRole: MemberRole,
  targetRole: MemberRole,
  nextRole?: MemberRole,
): boolean {
  if (!hasPermission(actorRole, 'team:manage')) return false;
  if (targetRole === 'owner') return false;
  if (nextRole === 'owner') return false;

  if (actorRole === 'owner') return true;
  // Admins can only manage employees and assign employee role.
  return targetRole === 'employee' && (nextRole === undefined || nextRole === 'employee');
}
