import {
  OrderSource,
  OrderStatus,
  PaymentStatus,
  PrismaClient,
  StockMovementType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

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
    { code: 'customers.read', module: 'customers', description: 'Voir les clients' },
    { code: 'customers.manage', module: 'customers', description: 'CRUD clients' },
    { code: 'deliveries.manage', module: 'deliveries', description: 'Gérer les livraisons' },
    { code: 'deliveries.run', module: 'deliveries', description: 'Exécuter missions livreur' },
    { code: 'catalog.read', module: 'catalog', description: 'Voir catégories / marques / produits' },
    { code: 'catalog.manage', module: 'catalog', description: 'CRUD catalogue' },
    { code: 'stock.read', module: 'stock', description: 'Voir le stock et alertes' },
    { code: 'stock.adjust', module: 'stock', description: 'Mouvements IN/OUT/ADJUSTMENT' },
    { code: 'finance.read', module: 'finance', description: 'Voir caisse / finances' },
    { code: 'finance.close_day', module: 'finance', description: 'Clôturer la journée' },
    { code: 'reports.read', module: 'reports', description: 'Consulter les rapports' },
    { code: 'audit.read', module: 'audit', description: 'Consulter l’audit' },
    { code: 'settings.manage', module: 'settings', description: 'Paramètres boutique' },
  ];

/** Permissions de base par rôle (Phase 3) */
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
    'customers.read',
    'customers.manage',
    'deliveries.manage',
    'catalog.read',
    'catalog.manage',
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
    'customers.read',
    'customers.manage',
    'deliveries.manage',
    'catalog.read',
    'catalog.manage',
    'stock.read',
    'finance.read',
    'finance.close_day',
    'reports.read',
  ],
  SALES_AGENT: [
    'auth.login',
    'orders.create',
    'orders.read',
    'customers.read',
    'customers.manage',
    'deliveries.manage',
    'catalog.read',
    'stock.read',
  ],
  STOCK_MANAGER: [
    'auth.login',
    'catalog.read',
    'catalog.manage',
    'stock.read',
    'stock.adjust',
    'orders.read',
    'customers.read',
  ],
  DELIVERY: ['auth.login', 'deliveries.run', 'orders.read'],
  ACCOUNTANT: [
    'auth.login',
    'finance.read',
    'finance.close_day',
    'reports.read',
    'orders.read',
    'customers.read',
    'deliveries.manage', // lecture + confirmation reversements (RBAC API via rôles)
  ],
};

/** Catalogue démo CI (aligné legacy + enrichi) */
const SEED_CATEGORIES = [
  'Soins visage',
  'Corps',
  'Maquillage',
  'Parfum',
  'Cheveux',
];

const SEED_BRANDS = ['Éclait Lab', 'Baobab Soft', 'Glow CI', 'AfroCare'];

const SEED_PRODUCTS: Array<{
  sku: string;
  name: string;
  brand: string;
  category: string;
  salePrice: number;
  costPrice: number;
  quantity: number;
  low: number;
  unit: string;
  description: string;
}> = [
  {
    sku: 'SOI-VC-30',
    name: 'Sérum Vitamine C Éclat',
    brand: 'Éclait Lab',
    category: 'Soins visage',
    salePrice: 18500,
    costPrice: 9200,
    quantity: 24,
    low: 8,
    unit: 'flacon',
    description: 'Sérum éclaircissant 30 ml — best-seller Abidjan',
  },
  {
    sku: 'COR-KAR-200',
    name: 'Crème hydratante karité',
    brand: 'Baobab Soft',
    category: 'Corps',
    salePrice: 9500,
    costPrice: 4200,
    quantity: 6,
    low: 5,
    unit: 'pot',
    description: 'Beurre de karité 200 ml',
  },
  {
    sku: 'MAQ-RA-01',
    name: 'Rouge à lèvres mat',
    brand: 'Glow CI',
    category: 'Maquillage',
    salePrice: 7500,
    costPrice: 3100,
    quantity: 18,
    low: 6,
    unit: 'unité',
    description: 'Teinte cocotte — longue tenue',
  },
  {
    sku: 'PAR-EN-50',
    name: 'Parfum Éclat Nuit',
    brand: 'Éclait Lab',
    category: 'Parfum',
    salePrice: 24500,
    costPrice: 12000,
    quantity: 10,
    low: 3,
    unit: 'flacon',
    description: 'Eau de parfum 50 ml',
  },
  {
    sku: 'CHE-CO-100',
    name: 'Huile capillaire coco',
    brand: 'AfroCare',
    category: 'Cheveux',
    salePrice: 6800,
    costPrice: 2800,
    quantity: 4,
    low: 5,
    unit: 'flacon',
    description: 'Huile coco & ricin 100 ml — sous seuil volontaire',
  },
  {
    sku: 'SOI-ARG-75',
    name: 'Masque argile verte',
    brand: 'Éclait Lab',
    category: 'Soins visage',
    salePrice: 8900,
    costPrice: 4000,
    quantity: 15,
    low: 5,
    unit: 'tube',
    description: 'Masque purifiant 75 ml',
  },
  {
    sku: 'COR-BEE-250',
    name: 'Lait corporel miel & karité',
    brand: 'Baobab Soft',
    category: 'Corps',
    salePrice: 7200,
    costPrice: 3100,
    quantity: 0,
    low: 4,
    unit: 'flacon',
    description: 'Rupture démo pour alertes',
  },
  {
    sku: 'MAQ-FON-01',
    name: 'Fond de teint teinte 04',
    brand: 'Glow CI',
    category: 'Maquillage',
    salePrice: 12500,
    costPrice: 5800,
    quantity: 12,
    low: 4,
    unit: 'flacon',
    description: 'Couvrance moyenne — teintes CI',
  },
];

async function upsertUserWithRole(params: {
  username: string;
  password: string;
  name: string;
  email: string;
  roleCode: string;
  roles: Array<{ id: string; code: string }>;
}) {
  const passwordHash = await bcrypt.hash(params.password, 12);
  const role = params.roles.find((r) => r.code === params.roleCode);
  if (!role) throw new Error(`Rôle ${params.roleCode} manquant`);

  const user = await prisma.user.upsert({
    where: { username: params.username },
    create: {
      name: params.name,
      username: params.username,
      email: params.email,
      passwordHash,
      isActive: true,
    },
    update: {
      name: params.name,
      email: params.email,
      passwordHash,
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: {
      userId_roleId: { userId: user.id, roleId: role.id },
    },
    create: { userId: user.id, roleId: role.id },
    update: {},
  });

  return user;
}

async function seedCatalog(superAdminId: string) {
  const categoryByName: Record<string, { id: string }> = {};
  for (const name of SEED_CATEGORIES) {
    const slug = slugify(name);
    const category = await prisma.category.upsert({
      where: { slug },
      create: { name, slug },
      update: { name },
    });
    categoryByName[name] = category;
  }

  const brandByName: Record<string, { id: string }> = {};
  for (const name of SEED_BRANDS) {
    const brand = await prisma.brand.upsert({
      where: { name },
      create: { name },
      update: {},
    });
    brandByName[name] = brand;
  }

  for (const p of SEED_PRODUCTS) {
    const existing = await prisma.product.findUnique({ where: { sku: p.sku } });
    if (existing) {
      // Ne pas écraser les stocks si déjà seedé / modifié
      await prisma.product.update({
        where: { sku: p.sku },
        data: {
          name: p.name,
          description: p.description,
          unit: p.unit,
          salePrice: p.salePrice,
          costPrice: p.costPrice,
          lowStockThreshold: p.low,
          categoryId: categoryByName[p.category]?.id,
          brandId: brandByName[p.brand]?.id,
          isActive: true,
        },
      });
      continue;
    }

    const product = await prisma.product.create({
      data: {
        sku: p.sku,
        name: p.name,
        description: p.description,
        unit: p.unit,
        salePrice: p.salePrice,
        costPrice: p.costPrice,
        lowStockThreshold: p.low,
        quantityOnHand: p.quantity,
        quantityReserved: 0,
        categoryId: categoryByName[p.category]?.id,
        brandId: brandByName[p.brand]?.id,
        isActive: true,
      },
    });

    if (p.quantity > 0) {
      await prisma.stockMovement.create({
        data: {
          productId: product.id,
          type: StockMovementType.IN,
          quantity: p.quantity,
          previousOnHand: 0,
          newOnHand: p.quantity,
          previousReserved: 0,
          newReserved: 0,
          note: 'Stock initial seed Phase 3',
          createdById: superAdminId,
        },
      });
    }
  }
}

async function seedPhase5Demo(superAdminId: string, livreurId: string) {
  const existing = await prisma.delivery.findFirst({
    where: { notes: 'Seed démo Phase 5' },
  });
  if (existing) return;

  const seqSetting = await prisma.setting.findUnique({
    where: { key: 'orders.next_seq' },
  });
  let next =
    seqSetting && typeof seqSetting.valueJson === 'number'
      ? seqSetting.valueJson
      : 1;

  const serum = await prisma.product.findUnique({ where: { sku: 'SOI-VC-30' } });
  const lipstick = await prisma.product.findUnique({
    where: { sku: 'MAQ-RA-01' },
  });
  if (!serum || !lipstick) return;

  // Assurer stock disponible pour réservation
  if (serum.quantityOnHand - serum.quantityReserved < 2) {
    await prisma.product.update({
      where: { id: serum.id },
      data: { quantityOnHand: serum.quantityOnHand + 10 },
    });
  }

  const customer = await prisma.customer.findFirst({
    where: { phone: '0707123456' },
  });

  const line = {
    productId: serum.id,
    productName: serum.name,
    sku: serum.sku,
    quantity: 1,
    unitPrice: serum.salePrice,
    discount: 0,
    lineTotal: serum.salePrice,
  };
  const deliveryFee = 2000;
  const total = line.lineTotal + deliveryFee;
  const number = `ECLAT-${String(next).padStart(6, '0')}`;

  const order = await prisma.order.create({
    data: {
      number,
      source: OrderSource.TIKTOK_LIVE,
      status: OrderStatus.READY_FOR_DELIVERY,
      paymentStatus: PaymentStatus.UNPAID,
      customerId: customer?.id,
      customerName: customer?.name ?? 'Aminata Koné',
      customerPhone: customer?.phone ?? '0707123456',
      subtotal: line.lineTotal,
      discountAmount: 0,
      deliveryFee,
      total,
      notes: 'Seed démo Phase 5 — prête à affecter',
      requiresDelivery: true,
      deliveryAddress: 'Riviera Palmeraie, près station Total',
      deliveryCity: 'Cocody',
      deliveryDistrict: 'Riviera 2',
      tiktokLiveId: 'live-eclat-demo',
      confirmedAt: new Date(),
      createdById: superAdminId,
      items: { create: [line] },
    },
    include: { items: true },
  });

  // Réserver stock (commande déjà READY)
  const product = await prisma.product.findUnique({ where: { id: serum.id } });
  if (product) {
    const prevR = product.quantityReserved;
    await prisma.product.update({
      where: { id: product.id },
      data: { quantityReserved: prevR + 1 },
    });
    await prisma.stockReservation.create({
      data: {
        productId: product.id,
        orderId: order.id,
        orderItemId: order.items[0].id,
        quantity: 1,
        status: 'ACTIVE',
      },
    });
    await prisma.stockMovement.create({
      data: {
        productId: product.id,
        type: StockMovementType.RESERVE,
        quantity: 1,
        previousOnHand: product.quantityOnHand,
        newOnHand: product.quantityOnHand,
        previousReserved: prevR,
        newReserved: prevR + 1,
        note: 'Réservation seed Phase 5',
        orderId: order.id,
        createdById: superAdminId,
      },
    });
  }

  await prisma.setting.upsert({
    where: { key: 'orders.next_seq' },
    create: { key: 'orders.next_seq', valueJson: next + 1 },
    update: { valueJson: next + 1 },
  });

  // Seconde commande déjà affectée au livreur (OUT_FOR_DELIVERY)
  next += 1;
  const number2 = `ECLAT-${String(next).padStart(6, '0')}`;
  const line2 = {
    productId: lipstick.id,
    productName: lipstick.name,
    sku: lipstick.sku,
    quantity: 1,
    unitPrice: lipstick.salePrice,
    discount: 0,
    lineTotal: lipstick.salePrice,
  };
  const fee2 = 1500;
  const order2 = await prisma.order.create({
    data: {
      number: number2,
      source: OrderSource.PHONE,
      status: OrderStatus.OUT_FOR_DELIVERY,
      paymentStatus: PaymentStatus.UNPAID,
      customerId: customer?.id,
      customerName: 'Yves Kouassi',
      customerPhone: '0505987654',
      subtotal: line2.lineTotal,
      discountAmount: 0,
      deliveryFee: fee2,
      total: line2.lineTotal + fee2,
      notes: 'Seed démo Phase 5',
      requiresDelivery: true,
      deliveryAddress: 'Siporex, Yopougon',
      deliveryCity: 'Yopougon',
      deliveryDistrict: 'Siporex',
      confirmedAt: new Date(),
      createdById: superAdminId,
      items: { create: [line2] },
    },
    include: { items: true },
  });

  const lip = await prisma.product.findUnique({ where: { id: lipstick.id } });
  if (lip && lip.quantityOnHand - lip.quantityReserved >= 1) {
    const prevR = lip.quantityReserved;
    await prisma.product.update({
      where: { id: lip.id },
      data: { quantityReserved: prevR + 1 },
    });
    await prisma.stockReservation.create({
      data: {
        productId: lip.id,
        orderId: order2.id,
        orderItemId: order2.items[0].id,
        quantity: 1,
        status: 'ACTIVE',
      },
    });
  }

  const delivery = await prisma.delivery.create({
    data: {
      orderId: order2.id,
      trackingCode: 'LIV-000001',
      status: OrderStatus.OUT_FOR_DELIVERY,
      address: 'Siporex, Yopougon',
      city: 'Yopougon',
      recipientName: 'Yves Kouassi',
      recipientPhone: '0505987654',
      deliveryFee: fee2,
      notes: 'Seed démo Phase 5',
    },
  });

  await prisma.deliveryAssignment.create({
    data: {
      deliveryId: delivery.id,
      courierUserId: livreurId,
      assignedById: superAdminId,
      status: 'IN_PROGRESS',
      acceptedAt: new Date(),
    },
  });

  await prisma.setting.upsert({
    where: { key: 'orders.next_seq' },
    create: { key: 'orders.next_seq', valueJson: next + 1 },
    update: { valueJson: next + 1 },
  });
  await prisma.setting.upsert({
    where: { key: 'deliveries.next_seq' },
    create: { key: 'deliveries.next_seq', valueJson: 2 },
    update: { valueJson: 2 },
  });
}

async function seedCustomersAndOrders(superAdminId: string) {
  const customers = [
    {
      name: 'Aminata Koné',
      phone: '0707123456',
      city: 'Cocody',
      address: 'Riviera Palmeraie',
      notes: 'Cliente TikTok régulière',
    },
    {
      name: 'Yves Kouassi',
      phone: '0505987654',
      city: 'Yopougon',
      address: 'Siporex',
      notes: 'Commandes téléphone',
    },
    {
      name: 'Fatou Diallo',
      phone: '0101234567',
      city: 'Plateau',
      address: 'Avenue Crosson',
      notes: 'Passage magasin',
    },
  ];

  const customerIds: string[] = [];
  for (const c of customers) {
    const existing = await prisma.customer.findFirst({
      where: { phone: c.phone },
    });
    if (existing) {
      customerIds.push(existing.id);
      continue;
    }
    const created = await prisma.customer.create({ data: c });
    customerIds.push(created.id);
  }

  const seqSetting = await prisma.setting.findUnique({
    where: { key: 'orders.next_seq' },
  });
  if (!seqSetting) {
    await prisma.setting.create({
      data: { key: 'orders.next_seq', valueJson: 1 },
    });
  }

  const existingDemo = await prisma.order.findFirst({
    where: { notes: 'Seed démo Phase 4' },
  });
  if (existingDemo) return;

  const serum = await prisma.product.findUnique({ where: { sku: 'SOI-VC-30' } });
  const lipstick = await prisma.product.findUnique({
    where: { sku: 'MAQ-RA-01' },
  });
  if (!serum || !lipstick) return;

  let next = 1;
  const setting = await prisma.setting.findUnique({
    where: { key: 'orders.next_seq' },
  });
  if (setting && typeof setting.valueJson === 'number') {
    next = setting.valueJson;
  }

  const number = `ECLAT-${String(next).padStart(6, '0')}`;
  const line1 = {
    productId: serum.id,
    productName: serum.name,
    sku: serum.sku,
    quantity: 1,
    unitPrice: serum.salePrice,
    discount: 0,
    lineTotal: serum.salePrice,
  };
  const line2 = {
    productId: lipstick.id,
    productName: lipstick.name,
    sku: lipstick.sku,
    quantity: 2,
    unitPrice: lipstick.salePrice,
    discount: 500,
    lineTotal: lipstick.salePrice * 2 - 500,
  };
  const subtotal = line1.lineTotal + line2.lineTotal;
  const deliveryFee = 1500;
  const discountAmount = 0;
  const total = subtotal - discountAmount + deliveryFee;

  await prisma.order.create({
    data: {
      number,
      source: OrderSource.PHONE,
      status: OrderStatus.NEW,
      paymentStatus: PaymentStatus.UNPAID,
      customerId: customerIds[0],
      customerName: customers[0].name,
      customerPhone: customers[0].phone,
      subtotal,
      discountAmount,
      deliveryFee,
      total,
      notes: 'Seed démo Phase 4',
      requiresDelivery: true,
      deliveryAddress: customers[0].address,
      deliveryCity: customers[0].city,
      deliveryDistrict: 'Riviera 2',
      createdById: superAdminId,
      items: { create: [line1, line2] },
    },
  });

  await prisma.setting.upsert({
    where: { key: 'orders.next_seq' },
    create: { key: 'orders.next_seq', valueJson: next + 1 },
    update: { valueJson: next + 1 },
  });
}

async function main() {
  console.log('🌱 Seed ECLAT-PLUS Phase 6…');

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
    process.env.SEED_SUPERADMIN_USERNAME?.trim() || 'Yass2';
  const password =
    process.env.SEED_SUPERADMIN_PASSWORD?.trim() || 'Yass@76660845';
  const name =
    process.env.SEED_SUPERADMIN_NAME?.trim() || 'Super Admin ECLAT-PLUS';
  const email =
    process.env.SEED_SUPERADMIN_EMAIL?.trim() || 'superadmin@eclat-plus.local';

  const superAdmin = await upsertUserWithRole({
    username,
    password,
    name,
    email,
    roleCode: 'SUPER_ADMIN',
    roles: allRoles,
  });

  // Comptes démo catalogue / RBAC (dev only — mots de passe documentés .env.example)
  await upsertUserWithRole({
    username: process.env.SEED_ADMIN_USERNAME?.trim() || 'admin',
    password: process.env.SEED_ADMIN_PASSWORD?.trim() || 'admin123',
    name: process.env.SEED_ADMIN_NAME?.trim() || 'Admin ECLAT-PLUS',
    email: process.env.SEED_ADMIN_EMAIL?.trim() || 'admin@eclat-plus.local',
    roleCode: 'ADMIN',
    roles: allRoles,
  });

  await upsertUserWithRole({
    username: process.env.SEED_STOCK_USERNAME?.trim() || 'stock',
    password: process.env.SEED_STOCK_PASSWORD?.trim() || 'stock123',
    name: 'Koffi Stock',
    email: 'stock@eclat-plus.local',
    roleCode: 'STOCK_MANAGER',
    roles: allRoles,
  });

  const livreur = await upsertUserWithRole({
    username: process.env.SEED_DELIVERY_USERNAME?.trim() || 'livreur',
    password: process.env.SEED_DELIVERY_PASSWORD?.trim() || 'livreur123',
    name: 'Jean Livreur',
    email: 'livreur@eclat-plus.local',
    roleCode: 'DELIVERY',
    roles: allRoles,
  });

  await upsertUserWithRole({
    username: process.env.SEED_DELIVERY2_USERNAME?.trim() || 'livreur2',
    password: process.env.SEED_DELIVERY2_PASSWORD?.trim() || 'livreur123',
    name: 'Mariam Livreuse',
    email: 'livreur2@eclat-plus.local',
    roleCode: 'DELIVERY',
    roles: allRoles,
  });

  await upsertUserWithRole({
    username: process.env.SEED_SALES_USERNAME?.trim() || 'vendeur',
    password: process.env.SEED_SALES_PASSWORD?.trim() || 'vendeur123',
    name: 'Awa Agent',
    email: 'vendeur@eclat-plus.local',
    roleCode: 'SALES_AGENT',
    roles: allRoles,
  });

  await upsertUserWithRole({
    username: process.env.SEED_ACCOUNTANT_USERNAME?.trim() || 'comptable',
    password: process.env.SEED_ACCOUNTANT_PASSWORD?.trim() || 'comptable123',
    name: 'Fatou Comptable',
    email: 'comptable@eclat-plus.local',
    roleCode: 'ACCOUNTANT',
    roles: allRoles,
  });

  await upsertUserWithRole({
    username: process.env.SEED_MANAGER_USERNAME?.trim() || 'gerant',
    password: process.env.SEED_MANAGER_PASSWORD?.trim() || 'gerant123',
    name: 'Koffi Gérant',
    email: 'gerant@eclat-plus.local',
    roleCode: 'MANAGER',
    roles: allRoles,
  });

  await prisma.cashRegister.upsert({
    where: { name: 'Caisse principale' },
    create: { name: 'Caisse principale', isActive: true },
    update: { isActive: true },
  });

  const expenseCategories = [
    'Achats',
    'Transport',
    'Livraison',
    'Salaires',
    'Loyer',
    'Électricité',
    'Eau',
    'Communication',
    'Autres',
  ];
  for (const name of expenseCategories) {
    await prisma.expenseCategory.upsert({
      where: { name },
      create: { name, isActive: true },
      update: { isActive: true },
    });
  }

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

  await seedCatalog(superAdmin.id);
  await seedCustomersAndOrders(superAdmin.id);
  await seedPhase5Demo(superAdmin.id, livreur.id);

  console.log('✅ Seed terminé');
  console.log(`   Super Admin : ${username}`);
  console.log('   Admin : admin (voir .env.example)');
  console.log('   Stock Manager : stock (voir .env.example)');
  console.log('   Agent commercial / Caissière : vendeur (voir .env.example)');
  console.log('   Livreurs : livreur / livreur2');
  console.log('   Gérant : gerant · Comptable : comptable');
  console.log('   Catalogue + clients / commandes / livraisons démo Phase 5–6');
  console.log('   Caisse : Caisse principale · catégories dépenses Phase 6');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
