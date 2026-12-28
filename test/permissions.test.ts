import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAccessRoute, canManageMemberRole, hasPermission } from '../lib/permissions';

test('employee role has operational access only and cannot see costs or admin sections', () => {
  assert.equal(hasPermission('employee', 'sales:create'), true);
  assert.equal(hasPermission('employee', 'sales:view'), true);
  assert.equal(hasPermission('employee', 'cash:operate'), true);
  assert.equal(hasPermission('employee', 'catalog:view'), true);

  assert.equal(hasPermission('employee', 'cash:view_expected'), false);
  assert.equal(hasPermission('employee', 'cash:reconcile'), false);
  assert.equal(hasPermission('employee', 'sales:cancel'), false);
  assert.equal(hasPermission('employee', 'catalog:view_costs'), false);
  assert.equal(hasPermission('employee', 'catalog:manage'), false);
  assert.equal(hasPermission('employee', 'suppliers:manage'), false);
  assert.equal(hasPermission('employee', 'reports:view'), false);
  assert.equal(hasPermission('employee', 'activity:view'), false);
  assert.equal(hasPermission('employee', 'team:manage'), false);
  assert.equal(hasPermission('employee', 'fiscal:manage'), false);
  assert.equal(hasPermission('employee', 'integrations:manage'), false);
});

test('route gating blocks restricted pages for employees while allowing owners and admins', () => {
  assert.equal(canAccessRoute('employee', '/'), true);
  assert.equal(canAccessRoute('employee', '/ventas'), true);
  assert.equal(canAccessRoute('employee', '/caja'), true);
  assert.equal(canAccessRoute('employee', '/productos'), true);

  assert.equal(canAccessRoute('employee', '/reportes'), false);
  assert.equal(canAccessRoute('employee', '/facturacion'), false);
  assert.equal(canAccessRoute('employee', '/integraciones'), false);
  assert.equal(canAccessRoute('employee', '/actividad'), false);
  assert.equal(canAccessRoute('employee', '/proveedores'), false);
  assert.equal(canAccessRoute('employee', '/empleados'), false);

  assert.equal(canAccessRoute('admin', '/reportes'), true);
  assert.equal(canAccessRoute('admin', '/facturacion'), true);
  assert.equal(canAccessRoute('admin', '/integraciones'), false);
  assert.equal(canAccessRoute('admin', '/empleados'), true);
  assert.equal(canAccessRoute('owner', '/empleados'), true);
  assert.equal(canAccessRoute('owner', '/integraciones'), true);
});

test('owner is the only role allowed to manage fiscal and Mercado Pago credentials', () => {
  assert.equal(hasPermission('owner', 'fiscal:manage'), true);
  assert.equal(hasPermission('owner', 'integrations:manage'), true);
  assert.equal(hasPermission('admin', 'fiscal:manage'), false);
  assert.equal(hasPermission('admin', 'integrations:manage'), false);
  assert.equal(hasPermission('owner', 'team:manage'), true);
  assert.equal(hasPermission('admin', 'team:manage'), true);
});

test('role management hierarchy protects owners and limits admins to employees', () => {
  // Owners can manage employees and admins, never another owner.
  assert.equal(canManageMemberRole('owner', 'employee', 'admin'), true);
  assert.equal(canManageMemberRole('owner', 'admin', 'employee'), true);
  assert.equal(canManageMemberRole('owner', 'owner', 'admin'), false);
  assert.equal(canManageMemberRole('owner', 'employee', 'owner'), false);

  // Admins can manage employees only and cannot promote to admin.
  assert.equal(canManageMemberRole('admin', 'employee'), true);
  assert.equal(canManageMemberRole('admin', 'employee', 'employee'), true);
  assert.equal(canManageMemberRole('admin', 'employee', 'admin'), false);
  assert.equal(canManageMemberRole('admin', 'admin'), false);
  assert.equal(canManageMemberRole('admin', 'owner'), false);

  // Employees cannot manage anyone.
  assert.equal(canManageMemberRole('employee', 'employee'), false);
});
