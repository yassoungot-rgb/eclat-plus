export type UserRole = 'superadmin' | 'admin' | 'vendeur' | 'magasinier' | 'livreur'
export type AppRoute =
  | '/'
  | '/stock'
  | '/ventes'
  | '/livraisons'
  | '/livreurs'
  | '/rapports'
  | '/utilisateurs'

export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Super Admin',
  admin: 'Gérant',
  vendeur: 'Vendeur',
  magasinier: 'Magasinier',
  livreur: 'Livreur',
}

export const MODULE_LABELS: Record<AppRoute, string> = {
  '/': 'Tableau de bord',
  '/stock': 'Stock',
  '/ventes': 'Ventes',
  '/livraisons': 'Livraisons',
  '/livreurs': 'Livreurs',
  '/rapports': 'Rapports',
  '/utilisateurs': 'Utilisateurs',
}

export const ALL_MODULES = Object.keys(MODULE_LABELS) as AppRoute[]
export const ALL_ROLES = Object.keys(ROLE_LABELS) as UserRole[]

export interface AuthUser {
  id: string
  name: string
  username: string
  role: UserRole
  livreurId?: string
}

export interface ManagedUser extends AuthUser {
  active: boolean
  createdAt: string
  updatedAt: string
}

export function canAccessWith(
  roleAccess: Record<string, string[]>,
  role: UserRole,
  path: string,
) {
  if (role === 'superadmin') return true
  const routes = roleAccess[role] || []
  if (role === 'admin' && path.startsWith('/utilisateurs')) return true
  if (path === '/') return routes.includes('/')
  return routes.some((r) => r !== '/' && (path === r || path.startsWith(`${r}/`)))
}

export function defaultRouteForWith(
  roleAccess: Record<string, string[]>,
  role: UserRole,
): AppRoute {
  if (role === 'superadmin') return '/'
  return ((roleAccess[role] || [])[0] as AppRoute) || '/'
}
