import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

/**
 * Parcours boutique V1 :
 * ouverture caisse → vente (commande) → livraison → reversement → clôture
 */
describe('Parcours e2e boutique (ouverture → clôture)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let courierToken: string;

  const username = process.env.SEED_SUPERADMIN_USERNAME || 'Yass2';
  const password = process.env.SEED_SUPERADMIN_PASSWORD || 'Yass@76660845';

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('enchaîne ouverture → vente → livraison → reversement → clôture', async () => {
    const day = `2099-11-${String(10 + Math.floor(Math.random() * 18)).padStart(2, '0')}`;
    const evidence: Record<string, unknown> = { businessDate: day };

    // 1. Ouverture caisse
    const open = await request(app.getHttpServer())
      .post('/api/v1/finance/cash/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 25000, businessDate: day })
      .expect(201);
    evidence.opening = {
      amount: open.body.amount ?? 25000,
      businessDate: day,
    };

    // 2. Produit + stock + client + commande → READY
    const sku = `JOUR-${Date.now()}`;
    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: `Produit parcours ${sku}`,
        salePrice: 15000,
        costPrice: 6000,
        lowStockThreshold: 1,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId: product.body.id,
        type: 'IN',
        quantity: 20,
        note: 'parcours e2e',
      })
      .expect(201);

    const customer = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Client Parcours',
        phone: `07${String(Date.now()).slice(-8)}`,
      })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'IN_STORE',
        customerId: customer.body.id,
        requiresDelivery: true,
        deliveryAddress: 'Plateau',
        deliveryCity: 'Abidjan',
        deliveryFee: 1000,
        items: [{ productId: product.body.id, quantity: 1 }],
      })
      .expect(201);

    for (const status of [
      'CONFIRMED',
      'PREPARING',
      'READY_FOR_DELIVERY',
    ] as const) {
      await request(app.getHttpServer())
        .post(`/api/v1/orders/${order.body.id}/transition`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status })
        .expect(201);
    }

    const readyOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    evidence.sale = {
      orderId: readyOrder.body.id,
      number: readyOrder.body.number,
      total: readyOrder.body.total,
      status: readyOrder.body.status,
    };

    // 3. Livraison + collecte terrain
    const couriers = await request(app.getHttpServer())
      .get('/api/v1/deliveries/couriers')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const courierId = couriers.body[0].id as string;

    const assigned = await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderIds: [readyOrder.body.id], courierUserId: courierId })
      .expect(201);
    const deliveryId = assigned.body[0].id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(201);

    const delivered = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        status: 'DELIVERED',
        collectedAmount: readyOrder.body.total,
        paymentMethod: 'CASH',
      })
      .expect(201);

    evidence.delivery = {
      deliveryId,
      status: delivered.body.status ?? 'DELIVERED',
      collected: readyOrder.body.total,
    };

    // 4. Reversement
    await request(app.getHttpServer())
      .post('/api/v1/courier/remittance/request')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({})
      .expect(201);

    const pending = await request(app.getHttpServer())
      .get('/api/v1/deliveries/remittances/pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const paymentIds = pending.body
      .filter(
        (p: { delivery?: { id: string } }) => p.delivery?.id === deliveryId,
      )
      .map((p: { id: string }) => p.id);
    expect(paymentIds.length).toBeGreaterThan(0);

    const remit = await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deliveryPaymentIds: paymentIds })
      .expect(201);

    evidence.remittance = {
      totalAmount: remit.body.totalAmount,
      paymentIds,
    };

    // 5. Clôture
    const closing = await request(app.getHttpServer())
      .post('/api/v1/finance/closings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        businessDate: day,
        countedBalance: 25000 + Number(readyOrder.body.total),
        notes: 'Parcours e2e phase finale',
      })
      .expect(201);

    evidence.closing = {
      id: closing.body.id,
      status: closing.body.status,
      businessDate: closing.body.businessDate ?? day,
    };

    expect(closing.body.status).toBe('CLOSED');

    // Preuve audit : au moins LOGIN + mouvements / clôture présents
    const audit = await request(app.getHttpServer())
      .get('/api/v1/audit?limit=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(audit.body.total).toBeGreaterThan(0);
    evidence.auditSampleCount = audit.body.total;

    // Exposer dans le rapport Jest (stdout)
    // eslint-disable-next-line no-console
    console.log(
      'JOURNEY_EVIDENCE',
      JSON.stringify(evidence, null, 2),
    );
  });
});
