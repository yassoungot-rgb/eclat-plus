import type { GestUser } from './api';
import {
  canAccessWith,
  defaultRouteFor,
  roleLabel,
  type AppRoute,
} from './roles';

export { roleLabel, canAccessWith, defaultRouteFor };
export type { AppRoute };

export function isCourier(user: GestUser | null): boolean {
  return user?.role === 'livreur';
}

export function isCourierOnly(user: GestUser | null): boolean {
  return isCourier(user);
}

export function canAccess(
  user: GestUser | null,
  roleAccess: Record<string, string[]>,
  path: AppRoute | string,
): boolean {
  if (!user) return false;
  return canAccessWith(roleAccess, user.role, path);
}

export function homeHref(
  user: GestUser | null,
  roleAccess: Record<string, string[]>,
): '/courier' | '/boutique' {
  if (!user) return '/boutique';
  if (isCourierOnly(user)) return '/courier';
  return '/boutique';
}
