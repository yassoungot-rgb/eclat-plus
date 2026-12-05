/** Keep in sync with src/lib/roles.ts ROLE_ACCESS_MODES.modules */
export const ROLE_MODE_MODULES: Record<string, string[]> = {
  superadmin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  admin: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  vendeur: ['/', '/stock', '/ventes', '/livraisons', '/rapports'],
  magasinier: ['/', '/stock'],
  livreur: ['/', '/livraisons'],
}

export const ROLE_MODE_FORBIDDEN: Record<string, string[]> = {
  superadmin: [],
  admin: [],
  vendeur: ['/livreurs', '/utilisateurs'],
  magasinier: ['/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  livreur: ['/stock', '/ventes', '/livreurs', '/rapports', '/utilisateurs'],
}

export const ROLE_MODE_REQUIRED: Record<string, string[]> = {
  superadmin: ROLE_MODE_MODULES.superadmin,
  admin: ['/', '/utilisateurs'],
  vendeur: ['/', '/ventes'],
  magasinier: ['/', '/stock'],
  livreur: ['/', '/livraisons'],
}

export function applyRoleModeModules(role: string): string[] {
  return [...(ROLE_MODE_MODULES[role] || [])]
}

export function canToggleRoleModule(role: string, route: string, enabled: boolean): string | null {
  if (role === 'superadmin') return 'Super Admin non modifiable.'
  if ((ROLE_MODE_FORBIDDEN[role] || []).includes(route) && enabled) {
    return 'Ce module est interdit pour ce mode d’accès.'
  }
  if ((ROLE_MODE_REQUIRED[role] || []).includes(route) && !enabled) {
    return 'Ce module est obligatoire pour ce mode d’accès.'
  }
  return null
}
