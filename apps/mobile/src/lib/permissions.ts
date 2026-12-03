import type { AuthUserDto } from '@eclat-plus/shared';

export function hasAnyRole(user: AuthUserDto | null, roles: string[]): boolean {
  if (!user) return false;
  return roles.some((r) =>
    user.roles.includes(r as AuthUserDto['roles'][number]),
  );
}

export function isCourier(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['DELIVERY']);
}

/** Livreur sans accès boutique (redirigé vers espace missions). */
export function isCourierOnly(user: AuthUserDto | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes('DELIVERY') &&
    !user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_AGENT'].includes(r),
    )
  );
}

export function canReadDashboard(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
    'SALES_AGENT',
  ]);
}

export function canReadOrders(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'SALES_AGENT',
    'STOCK_MANAGER',
  ]);
}

export function canReadStock(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'STOCK_MANAGER',
    'SALES_AGENT',
  ]);
}

export function canManageDeliveries(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'SALES_AGENT',
  ]);
}

export function canReadFinance(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

export function canReadReports(user: AuthUserDto | null): boolean {
  return canReadFinance(user);
}

export function canViewDeliveryReports(user: AuthUserDto | null): boolean {
  return canReadFinance(user);
}
