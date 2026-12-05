import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Fournisseurs & achats', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let stockToken: string;
  let accountantToken: string;
  let deliveryToken: string;
  let salesToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(process.env.API_PREFIX || 'api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const login = async (username: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username, password })
        .expect(200);
      return res.body.accessToken as string;
    };

    adminToken = await login(
      process.env.SEED_SUPERADMIN_USERNAME || 'superadmin',
      process.env.SEED_SUPERADMIN_PASSWORD || 'super123',
    );
    stockToken = await login(
      process.env.SEED_STOCK_USERNAME || 'stock',
      process.env.SEED_STOCK_PASSWORD || 'stock123',
    );
    accountantToken = await login(
      process.env.SEED_ACCOUNTANT_USERNAME || 'comptable',
      process.env.SEED_ACCOUNTANT_PASSWORD || 'comptable123',
    );
    deliveryToken = await login(
      process.env.SEED_DELIVERY_USERNAME || 'livreur',
      process.env.SEED_DELIVERY_PASSWORD || 'livreur123',
    );
    salesToken = await login(
      process.env.SEED_SALES_USERNAME || 'vendeur',
      process.env.SEED_SALES_PASSWORD || 'vendeur123',
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('CRUD fournisseur + RBAC (livreur 403)', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${stockToken}`)
      .send({
        name: `Fournisseur Test ${Date.now()}`,
        phone: '0707000001',
        address: 'Marcory Zone 4',
      })
      .expect(201);

    expect(created.body.name).toContain('Fournisseur Test');
    expect(created.body.debtTotal).toBe(0);

    await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${created.body.id}`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({ name: 'Interdit' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/suppliers')
      .set('Authorization', `Bearer ${salesToken}`)
      .expect(403);
  });

  it('réception augmente le stock ; dette mise à jour au paiement', async () => {
    const sku = `ACH-TST-${Date.now()}`;
    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: 'Crème test achat',
        salePrice: 8000,
        costPrice: 3000,
      })
      .expect(201);

    const onHandBefore = product.body.quantityOnHand as number;

    const supplier = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Distri ${Date.now()}`, phone: '0505000099' })
      .expect(201);

    const purchase = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${stockToken}`)
      .send({
        supplierId: supplier.body.id,
        markOrdered: true,
        items: [
          {
            productId: product.body.id,
            quantity: 15,
            unitCost: 3500,
          },
        ],
        notes: 'Commande test',
      })
      .expect(201);

    expect(purchase.body.number).toMatch(/^ACH-\d{6}$/);
    expect(purchase.body.status).toBe('ORDERED');
    expect(purchase.body.totalCost).toBe(15 * 3500);
    expect(purchase.body.amountPaid).toBe(0);
    expect(purchase.body.amountDue).toBe(15 * 3500);

    const received = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/receive`)
      .set('Authorization', `Bearer ${stockToken}`)
      .send({ note: 'Réception OK' })
      .expect(201);

    expect(received.body.status).toBe('RECEIVED');
    expect(received.body.receivedAt).toBeTruthy();
    expect(received.body.amountDue).toBe(15 * 3500);

    const productAfter = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(productAfter.body.quantityOnHand).toBe(onHandBefore + 15);
    expect(productAfter.body.costPrice).toBe(3500);

    const movements = await request(app.getHttpServer())
      .get(`/api/v1/stock/movements?productId=${product.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const linked = (movements.body as Array<{ purchaseId?: string; type: string }>)
      .filter((m) => m.purchaseId === purchase.body.id);
    expect(linked.length).toBeGreaterThanOrEqual(1);
    expect(linked[0].type).toBe('IN');

    // Double réception refusée
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/receive`)
      .set('Authorization', `Bearer ${stockToken}`)
      .send({})
      .expect(409);

    // Stock manager ne paie pas
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/payments`)
      .set('Authorization', `Bearer ${stockToken}`)
      .send({ amount: 10000, method: 'CASH' })
      .expect(403);

    const cats = await request(app.getHttpServer())
      .get('/api/v1/finance/expense-categories')
      .set('Authorization', `Bearer ${accountantToken}`)
      .expect(200);
    const achatsCat = (cats.body as Array<{ id: string; name: string }>).find(
      (c) => c.name === 'Achats',
    );
    expect(achatsCat).toBeTruthy();

    // Ouvrir caisse du jour si besoin (409 si déjà ouverte)
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/finance/cash/open')
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ amount: 100000 });
    expect([201, 409]).toContain(openRes.status);

    const paid = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/payments`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: 20000,
        method: 'WAVE',
        recordExpense: true,
        categoryId: achatsCat!.id,
        description: 'Acompte fournisseur',
      })
      .expect(201);

    expect(paid.body.amountPaid).toBe(20000);
    expect(paid.body.amountDue).toBe(15 * 3500 - 20000);
    expect(paid.body.expenses?.length).toBeGreaterThanOrEqual(1);

    const debts = await request(app.getHttpServer())
      .get('/api/v1/purchases/debts')
      .set('Authorization', `Bearer ${accountantToken}`)
      .expect(200);

    expect(debts.body.totals.amountDue).toBeGreaterThanOrEqual(
      paid.body.amountDue,
    );

    // Surpaiement refusé
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/payments`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: paid.body.amountDue + 1,
        method: 'CASH',
      })
      .expect(400);

    // Solde restant sans nouvelle dépense
    const settled = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchase.body.id}/payments`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        amount: paid.body.amountDue,
        method: 'CASH',
        recordExpense: false,
      })
      .expect(201);

    expect(settled.body.amountDue).toBe(0);
    expect(settled.body.amountPaid).toBe(15 * 3500);
  });
});
