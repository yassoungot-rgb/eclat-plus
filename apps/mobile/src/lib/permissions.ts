import type { GestUser } from './api';

export function isCourier(user: GestUser | null): boolean {
  return user?.role === 'livreur';
}

export function isCourierOnly(user: GestUser | null): boolean {
  return isCourier(user);
}

export function canReadDashboard(user: GestUser | null): boolean {
  if (!user) return false;
  // Aligné sur canManageFinance live (admin / superadmin / comptable)
  return ['superadmin', 'admin', 'comptable'].includes(user.role);
}

export function canReadOrders(user: GestUser | null): boolean {
  if (!user) return false;
  return [
    'superadmin',
    'admin',
    'gerant',
    'vendeur',
    'caissiere',
    'comptable',
  ].includes(user.role);
}

export function canReadStock(user: GestUser | null): boolean {
  if (!user) return false;
  return ['superadmin', 'admin', 'gerant', 'magasinier', 'vendeur'].includes(
    user.role,
  );
}

export function canManageDeliveries(user: GestUser | null): boolean {
  if (!user) return false;
  return [
    'superadmin',
    'admin',
    'gerant',
    'vendeur',
    'caissiere',
    'livreur',
  ].includes(user.role);
}

export function canReadFinance(user: GestUser | null): boolean {
  if (!user) return false;
  return ['superadmin', 'admin', 'comptable'].includes(user.role);
}

export function canReadReports(user: GestUser | null): boolean {
  return canReadFinance(user);
}

export function roleLabel(role: string | undefined): string {
  if (!role) return '';
  const map: Record<string, string> = {
    superadmin: 'Super Admin',
    admin: 'Admin',
    gerant: 'Gérant',
    vendeur: 'Vendeur',
    magasinier: 'Magasinier',
    livreur: 'Livreur',
    comptable: 'Comptable',
    caissiere: 'Caissière',
  };
  return map[role] || role;
}
