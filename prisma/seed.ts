import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ROLES: Array<{
  code: string;
  name: string;
  description: string;
}> = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Admin',
    description: 'Contrôle total ECLAT-PLUS (au-dessus d’Admin)',
  },
  {
    code: 'ADMIN',
    name: 'Administrateur',
    description: 'Administration boutique',
  },
  {
    code: 'MANAGER',
    name: 'Gérant',
    description: 'Pilotage opérationnel magasin',
  },
  {
    code: 'SALES_AGENT',
    name: 'Agent commercial',
    description: 'Prise de commandes (téléphone, TikTok, magasin)',
  },
  {
    code: 'STOCK_MANAGER',
    name: 'Gestionnaire de stock',
    description: 'Catalogue, mouvements, inventaire',
  },
  {
    code: 'DELIVERY',
    name: 'Livreur',
    description: 'Livraisons et encaissements terrain',
  },
  {
    code: 'ACCOUNTANT',
    name: 'Comptable',
    description: 'Caisse, dépenses, clôtures, rapports',
  },
];

const PERMISSIONS: Array<{ code: string; module: string; description: string }> =
  [
    { code: 'auth.login', module: 'auth', description: 'Se connecter' },
    { code: 'users.read', module: 'users', description: 'Lister les utilisateurs' },
    { code: 'users.manage', module: 'users', description: 'Créer / modifier utilisateurs' },
    { code: 'roles.manage', module: 'roles', description: 'Gérer rôles et permissions' },
    { code: 'orders.create', module: 'orders', description: 'Créer une commande' },
    { code: 'orders.read', module: 'orders', description: 'Voir les commandes' },
    { code: 'orders.cancel', module: 'orders', description: 'Annuler une commande' },
    { code: 'deliveries.manage', module: 'deliveries', description: 'Gérer les livraisons' },
    { code: 'deliveries.run', module: 'deliveries', description: 'Exécuter missions livreur' },
    { code: 'stock.read', module: 'stock', description: 'Voir le stock' },
    { code: 'stock.adjust', module: 'stock', description: 'Ajuster le stock' },
    { code: 'finance.read', module: 'finance', description: 'Voir caisse / finances' },
    { code: 'finance.close_day', module: 'finance', description: 'Clôturer la journée' },
    { code: 'reports.read', module: 'reports', description: 'Consulter les rapports' },
    { code: 'audit.read', module: 'audit', description: 'Consulter l’audit' },
    { code: 'settings.manage', module: 'settings', description: 'Paramètres boutique' },
  ];

/** Permissions de base par rôle (Phase 2 — matrix minimale) */
const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  SUPER_ADMIN: PERMISSIONS.map((p) => p.code),
  ADMIN: [
    'auth.login',
    'users.read',
    'users.manage',
    'roles.manage',
    'orders.create',
    'orders.read',
    'orders.cancel',
    'deliveries.manage',
    'stock.read',
    'stock.adjust',
    'finance.read',
    'finance.close_day',
    'reports.read',
    'audit.read',
    'settings.manage',
  ],
  MANAGER: [
    'auth.login',
    'users.read',
    'orders.create',
    'orders.read',
    'orders.cancel',
    'deliveries.manage',
    'stock.read',
    'finance.read',
    'finance.close_day',
    'reports.read',
  ],
  SALES_AGENT: [
    'auth.login',
    'orders.create',
    'orders.read',
    'deliveries.manage',
    'stock.read',
  ],
  STOCK_MANAGER: [
    'auth.login',
    'stock.read',
    'stock.adjust',
    'orders.read',
  ],
  DELIVERY: ['auth.login', 'deliveries.run', 'orders.read'],
  ACCOUNTANT: [
    'auth.login',
    'finance.read',
    'finance.close_day',
    'reports.read',
    'orders.read',
  ],
};

async function main() {
  console.log('🌱 Seed ECLAT-PLUS…');

  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      create: role,
      update: { name: role.name, description: role.description },
    });
  }

  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      create: perm,
      update: { module: perm.module, description: perm.description },
    });
  }

  const allRoles = await prisma.role.findMany();
  const allPerms = await prisma.permission.findMany();
  const permByCode = Object.fromEntries(allPerms.map((p) => [p.code, p]));

  for (const role of allRoles) {
    const codes = ROLE_PERMISSION_MAP[role.code] ?? [];
    for (const code of codes) {
      const permission = permByCode[code];
      if (!permission) continue;
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }

  const username =
    process.env.SEED_SUPERADMIN_USERNAME?.trim() || 'superadmin';
  const password =
    process.env.SEED_SUPERADMIN_PASSWORD?.trim() || 'super123';
  const name =
    process.env.SEED_SUPERADMIN_NAME?.trim() || 'Super Admin ECLAT-PLUS';
  const email =
    process.env.SEED_SUPERADMIN_EMAIL?.trim() || 'superadmin@eclat-plus.local';

  const passwordHash = await bcrypt.hash(password, 12);
  const superRole = allRoles.find((r) => r.code === 'SUPER_ADMIN');
  if (!superRole) throw new Error('Rôle SUPER_ADMIN manquant');

  const superAdmin = await prisma.user.upsert({
    where: { username },
    create: {
      name,
      username,
      email,
      passwordHash,
      isActive: true,
    },
    update: {
      name,
      email,
      passwordHash,
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: {
      userId_roleId: { userId: superAdmin.id, roleId: superRole.id },
    },
    create: { userId: superAdmin.id, roleId: superRole.id },
    update: {},
  });

  await prisma.cashRegister.upsert({
    where: { name: 'Caisse principale' },
    create: { name: 'Caisse principale', isActive: true },
    update: { isActive: true },
  });

  const settings: Array<{ key: string; valueJson: unknown }> = [
    { key: 'store.name', valueJson: 'ECLAT-PLUS' },
    { key: 'store.timezone', valueJson: 'Africa/Abidjan' },
    { key: 'currency', valueJson: 'XOF' },
    { key: 'ca.policy', valueJson: 'PAID_OR_DELIVERED' },
    { key: 'payments.partial', valueJson: false },
    { key: 'cash.single_register', valueJson: true },
  ];

  for (const s of settings) {
    await prisma.setting.upsert({
      where: { key: s.key },
      create: { key: s.key, valueJson: s.valueJson as object },
      update: { valueJson: s.valueJson as object },
    });
  }

  console.log('✅ Seed terminé');
  console.log(`   Super Admin : ${username} (mot de passe via .env / .env.example)`);
  console.log('   Caisse : Caisse principale');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
