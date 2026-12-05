import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Finances & bilan journalier (Phase 6)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let courierToken: string;
  let stockToken: string;

  const username = process.env.SEED_SUPERADMIN_USERNAME || 'superadmin';
  const password = process.env.SEED_SUPERADMIN_PASSWORD || 'super123';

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

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    adminToken = adminLogin.body.accessToken;

    const courierLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_DELIVERY_USERNAME || 'livreur',
        password: process.env.SEED_DELIVERY_PASSWORD || 'livreur123',
      })
      .expect(200);
    courierToken = courierLogin.body.accessToken;

    const stockLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_STOCK_USERNAME || 'stock',
        password: process.env.SEED_STOCK_PASSWORD || 'stock123',
      })
      .expect(200);
    stockToken = stockLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  async function createReadyOrder(opts?: {
    qty?: number;
    salePrice?: number;
    costPrice?: number;
  }) {
    const qty = opts?.qty ?? 1;
    const salePrice = opts?.salePrice ?? 10000;
    const sku = `FIN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: `Produit fin ${sku}`,
        salePrice,
        costPrice: opts?.costPrice ?? 4000,
        lowStockThreshold: 1,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: product.body.id, type: 'IN', quantity: 30 })
      .expect(201);

    const customer = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Client Finance',
        phone: `07${String(Date.now()).slice(-8)}`,
      })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'PHONE',
        customerId: customer.body.id,
        requiresDelivery: true,
        deliveryAddress: 'Cocody Riviera',
        deliveryCity: 'Abidjan',
        deliveryFee: 1500,
        items: [{ productId: product.body.id, quantity: qty }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PREPARING' })
      .expect(201);

    const ready = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'READY_FOR_DELIVERY' })
      .expect(201);

    return {
      orderId: ready.body.id as string,
      total: ready.body.total as number,
      paymentStatus: ready.body.paymentStatus as string,
      productId: product.body.id as string,
    };
  }

  async function getCourierId() {
    const list = await request(app.getHttpServer())
      .get('/api/v1/deliveries/couriers')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(list.body.length).toBeGreaterThan(0);
    return list.body[0].id as string;
  }

  it('impayé hors recettes dashboard ; encaissement SALE_RECEIPT compte', async () => {
    const ready = await createReadyOrder({ salePrice: 12000 });

    const before = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const unpaid = await request(app.getHttpServer())
      .get('/api/v1/finance/payments/unpaid')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(unpaid.body.some((o: { id: string }) => o.id === ready.orderId)).toBe(
      true,
    );

    // Confirmé non payé ≠ CA (pas encore livré)
    expect(ready.paymentStatus).toBe('UNPAID');

    await request(app.getHttpServer())
      .post('/api/v1/finance/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderId: ready.orderId, method: 'WAVE' })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(after.body.encaissements.total).toBeGreaterThanOrEqual(
      before.body.encaissements.total + ready.total,
    );
    expect(after.body.ca.total).toBeGreaterThanOrEqual(
      before.body.ca.total + ready.total,
    );
  });

  it('livrer + collecter + reverser ne double pas le CA ni les recettes SALE_RECEIPT', async () => {
    const ready = await createReadyOrder({ salePrice: 9000 });
    const courierId = await getCourierId();

    const dash0 = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const assigned = await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderIds: [ready.orderId], courierUserId: courierId })
      .expect(201);
    const deliveryId = assigned.body[0].id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        status: 'DELIVERED',
        collectedAmount: ready.total,
        paymentMethod: 'CASH',
      })
      .expect(201);

    const dashDelivered = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Livré → CA augmente une fois
    expect(dashDelivered.body.ca.total).toBeGreaterThanOrEqual(
      dash0.body.ca.total + ready.total,
    );
    // Collecte terrain ≠ SALE_RECEIPT
    expect(dashDelivered.body.encaissements.total).toBe(
      dash0.body.encaissements.total,
    );

    const caAfterDeliver = dashDelivered.body.ca.total as number;
    const receiptsAfterDeliver = dashDelivered.body.encaissements
      .total as number;

    await request(app.getHttpServer())
      .post('/api/v1/courier/remittance/request')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({})
      .expect(201);

    const pending = await request(app.getHttpServer())
      .get('/api/v1/deliveries/remittances/pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const ids = pending.body
      .filter(
        (p: { delivery?: { id: string } }) => p.delivery?.id === deliveryId,
      )
      .map((p: { id: string }) => p.id);
    expect(ids.length).toBeGreaterThan(0);

    const remit = await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deliveryPaymentIds: ids })
      .expect(201);

    expect(remit.body.totalAmount).toBe(ready.total);

    const dashRemit = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Anti double comptage : CA et SALE_RECEIPT inchangés après reversement
    expect(dashRemit.body.ca.total).toBe(caAfterDeliver);
    expect(dashRemit.body.encaissements.total).toBe(receiptsAfterDeliver);
    expect(dashRemit.body.remittances.total).toBeGreaterThanOrEqual(
      dashDelivered.body.remittances.total + ready.total,
    );
    expect(dashRemit.body.remittances.doublesCa).toBe(false);

    const cash = await request(app.getHttpServer())
      .get('/api/v1/finance/cash')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cash.body.C_remittances).toBeGreaterThanOrEqual(ready.total);
  });

  it('clôture verrouille la journée (dépense / paiement refusés)', async () => {
    // Jour isolé via businessDate explicite pour éviter collision avec autres tests
    const day = `2099-06-${String(10 + Math.floor(Math.random() * 18)).padStart(2, '0')}`;

    await request(app.getHttpServer())
      .post('/api/v1/finance/cash/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 5000, businessDate: day })
      .expect(201);

    const cats = await request(app.getHttpServer())
      .get('/api/v1/finance/expense-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cats.body.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryId: cats.body[0].id,
        amount: 1000,
        method: 'CASH',
        description: 'Test avant clôture',
        spentAt: `${day}T10:00:00.000Z`,
      })
      .expect(201);

    const preview = await request(app.getHttpServer())
      .get(`/api/v1/finance/closings/preview?date=${day}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(preview.body.A_openingBalance).toBe(5000);
    expect(preview.body.D_expenses).toBe(1000);
    expect(preview.body.E_expectedBalance).toBe(4000);

    await request(app.getHttpServer())
      .post('/api/v1/finance/closings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        businessDate: day,
        countedBalance: 4000,
        notes: 'OK',
      })
      .expect(201);

    // Verrou : nouvelle dépense refusée
    await request(app.getHttpServer())
      .post('/api/v1/finance/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryId: cats.body[0].id,
        amount: 500,
        method: 'CASH',
        description: 'Après clôture',
        spentAt: `${day}T18:00:00.000Z`,
      })
      .expect(409);

    // Double clôture refusée
    await request(app.getHttpServer())
      .post('/api/v1/finance/closings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ businessDate: day, countedBalance: 4000 })
      .expect(409);

    const hist = await request(app.getHttpServer())
      .get('/api/v1/finance/closings')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      hist.body.some(
        (c: { businessDate: string; status: string }) =>
          String(c.businessDate).startsWith(day) && c.status === 'CLOSED',
      ),
    ).toBe(true);
  });

  it('RBAC : stock manager ne lit pas la finance', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/finance/cash')
      .set('Authorization', `Bearer ${stockToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${stockToken}`)
      .expect(403);
  });
});
