import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Livraisons & livreurs (Phase 5)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let courierToken: string;
  let salesToken: string;
  let stockToken: string;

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

    const salesLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_SALES_USERNAME || 'vendeur',
        password: process.env.SEED_SALES_PASSWORD || 'vendeur123',
      })
      .expect(200);
    salesToken = salesLogin.body.accessToken;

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

  async function createReadyOrder(qty = 2) {
    const sku = `DEL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: `Produit liv ${sku}`,
        salePrice: 8000,
        lowStockThreshold: 1,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: product.body.id, type: 'IN', quantity: 20 })
      .expect(201);

    const customer = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Client Livraison',
        phone: `07${String(Date.now()).slice(-8)}`,
      })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        source: 'PHONE',
        customerId: customer.body.id,
        deliveryFee: 1500,
        requiresDelivery: true,
        deliveryAddress: 'Test address Cocody',
        deliveryCity: 'Cocody',
        deliveryDistrict: 'Angré',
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

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'READY_FOR_DELIVERY' })
      .expect(201);

    const productAfter = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    return {
      orderId: order.body.id as string,
      productId: product.body.id as string,
      reserved: productAfter.body.quantityReserved as number,
      onHand: productAfter.body.quantityOnHand as number,
      qty,
    };
  }

  async function getCourierId() {
    const list = await request(app.getHttpServer())
      .get('/api/v1/deliveries/couriers')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const courier = list.body.find(
      (c: { username: string }) =>
        c.username === (process.env.SEED_DELIVERY_USERNAME || 'livreur'),
    );
    expect(courier).toBeTruthy();
    return courier.id as string;
  }

  it('RBAC : stock ne peut pas affecter ; livreur ne gère pas le board', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${stockToken}`)
      .send({ orderIds: ['x'], courierUserId: 'y' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/deliveries')
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(403);
  });

  it('affecte plusieurs commandes à un livreur', async () => {
    const a = await createReadyOrder(1);
    const b = await createReadyOrder(1);
    const courierId = await getCourierId();

    const assigned = await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderIds: [a.orderId, b.orderId],
        courierUserId: courierId,
      })
      .expect(201);

    expect(assigned.body).toHaveLength(2);
    expect(assigned.body[0].status).toBe('ASSIGNED');
    expect(assigned.body[1].status).toBe('ASSIGNED');

    const missions = await request(app.getHttpServer())
      .get('/api/v1/courier/missions')
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(200);

    const ids = missions.body.map(
      (m: { delivery: { orderId: string } }) => m.delivery.orderId,
    );
    expect(ids).toEqual(expect.arrayContaining([a.orderId, b.orderId]));
  });

  it('livrée consomme la réservation (OUT) ; double sortie refusée', async () => {
    const ready = await createReadyOrder(2);
    const courierId = await getCourierId();

    const assigned = await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderIds: [ready.orderId], courierUserId: courierId })
      .expect(201);

    const deliveryId = assigned.body[0].id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(201);

    const delivered = await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({
        status: 'DELIVERED',
        collectedAmount: 17500,
        paymentMethod: 'WAVE',
      })
      .expect(201);

    expect(delivered.body.status).toBe('DELIVERED');
    expect(delivered.body.payments.length).toBeGreaterThanOrEqual(1);

    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${ready.productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(product.body.quantityOnHand).toBe(ready.onHand - ready.qty);
    expect(product.body.quantityReserved).toBe(ready.reserved - ready.qty);

    // Double sortie
    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' })
      .expect(400);
  });

  it('échec + retour boutique libère la réservation', async () => {
    const ready = await createReadyOrder(1);
    const courierId = await getCourierId();

    const assigned = await request(app.getHttpServer())
      .post('/api/v1/deliveries/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderIds: [ready.orderId], courierUserId: courierId })
      .expect(201);
    const deliveryId = assigned.body[0].id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/courier/missions/${deliveryId}/status`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/courier/missions/${deliveryId}/status`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ status: 'DELIVERY_FAILED', notes: 'Client absent' })
      .expect(201);

    // Livreur ne peut pas faire le retour boutique
    await request(app.getHttpServer())
      .post(`/api/v1/courier/missions/${deliveryId}/status`)
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ status: 'RETURNED_TO_STORE' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/deliveries/${deliveryId}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RETURNED_TO_STORE', notes: 'Colis vérifié OK' })
      .expect(201);

    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${ready.productId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Réservation libérée, onHand inchangé
    expect(product.body.quantityOnHand).toBe(ready.onHand);
    expect(product.body.quantityReserved).toBe(ready.reserved - ready.qty);
  });

  it('reversement : livreur déclare, admin confirme (pas de self-service seul)', async () => {
    const ready = await createReadyOrder(1);
    const courierId = await getCourierId();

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
        collectedAmount: 9500,
        paymentMethod: 'CASH',
      })
      .expect(201);

    // Confirm sans demande → refusé
    const paymentsBefore = await request(app.getHttpServer())
      .get('/api/v1/courier/collections')
      .set('Authorization', `Bearer ${courierToken}`)
      .expect(200);

    const unpaid = paymentsBefore.body.payments.filter(
      (p: { remittedAt: string | null; remittanceRequestedAt: string | null }) =>
        !p.remittedAt && !p.remittanceRequestedAt,
    );
    expect(unpaid.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deliveryPaymentIds: [unpaid[0].id] })
      .expect(400);

    // Livreur ne peut pas confirmer
    await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({ deliveryPaymentIds: [unpaid[0].id] })
      .expect(403);

    const reqRemit = await request(app.getHttpServer())
      .post('/api/v1/courier/remittance/request')
      .set('Authorization', `Bearer ${courierToken}`)
      .send({})
      .expect(201);

    expect(reqRemit.body.count).toBeGreaterThan(0);

    const pending = await request(app.getHttpServer())
      .get('/api/v1/deliveries/remittances/pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const ids = pending.body.map((p: { id: string }) => p.id);
    expect(ids).toEqual(expect.arrayContaining(reqRemit.body.paymentIds));

    const confirmed = await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deliveryPaymentIds: reqRemit.body.paymentIds })
      .expect(201);

    expect(confirmed.body.totalAmount).toBe(reqRemit.body.totalAmount);
    expect(confirmed.body.cashTransactionId).toBeTruthy();

    // Double confirm refusé
    await request(app.getHttpServer())
      .post('/api/v1/deliveries/remittances/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ deliveryPaymentIds: reqRemit.body.paymentIds })
      .expect(400);
  });

  it('rapport journalier livreur accessible', async () => {
    const report = await request(app.getHttpServer())
      .get('/api/v1/deliveries/reports/daily')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(report.body.reports).toBeDefined();
    expect(Array.isArray(report.body.reports)).toBe(true);
  });
});
