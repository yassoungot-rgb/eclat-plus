import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Clients & commandes (Phase 4)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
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

  async function createProductWithStock(qty: number) {
    const sku = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: `Produit commande ${sku}`,
        salePrice: 5000,
        lowStockThreshold: 2,
      })
      .expect(201);

    if (qty > 0) {
      await request(app.getHttpServer())
        .post('/api/v1/stock/movements')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ productId: created.body.id, type: 'IN', quantity: qty })
        .expect(201);
    }

    return created.body as { id: string; sku: string; salePrice: number };
  }

  it('CRUD client + recherche téléphone', async () => {
    const phone = `07${String(Date.now()).slice(-8)}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        name: 'Test Client Phase4',
        phone,
        city: 'Cocody',
      })
      .expect(201);

    expect(created.body.phone).toBe(phone);

    const found = await request(app.getHttpServer())
      .get(`/api/v1/customers?phone=${phone}`)
      .set('Authorization', `Bearer ${salesToken}`)
      .expect(200);

    expect(found.body.some((c: { id: string }) => c.id === created.body.id)).toBe(
      true,
    );
  });

  it('crée une commande multi-lignes avec totaux auto', async () => {
    const p1 = await createProductWithStock(20);
    const p2 = await createProductWithStock(20);

    const customer = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Multi Lignes', phone: `05${String(Date.now()).slice(-8)}` })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        source: 'PHONE',
        customerId: customer.body.id,
        discountAmount: 1000,
        deliveryFee: 1500,
        requiresDelivery: true,
        deliveryAddress: 'Rue test',
        deliveryCity: 'Cocody',
        deliveryDistrict: 'Angré',
        items: [
          { productId: p1.id, quantity: 2, discount: 0 },
          { productId: p2.id, quantity: 1, discount: 500 },
        ],
      })
      .expect(201);

    expect(order.body.number).toMatch(/^ECLAT-\d{6}$/);
    expect(order.body.items).toHaveLength(2);
    const expectedSubtotal = p1.salePrice * 2 + (p2.salePrice * 1 - 500);
    expect(order.body.subtotal).toBe(expectedSubtotal);
    expect(order.body.total).toBe(expectedSubtotal - 1000 + 1500);
    expect(order.body.deliveryDistrict).toBe('Angré');
    expect(order.body.status).toBe('NEW');
    expect(order.body.paymentStatus).toBe('UNPAID');
  });

  it('confirmer réserve le stock ; annuler libère', async () => {
    const product = await createProductWithStock(10);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'IN_STORE',
        customerName: 'Réservation Test',
        customerPhone: '0101112233',
        items: [{ productId: product.id, quantity: 3 }],
      })
      .expect(201);

    const confirmed = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(201);

    expect(confirmed.body.status).toBe('CONFIRMED');

    const afterConfirm = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(afterConfirm.body.quantityOnHand).toBe(10);
    expect(afterConfirm.body.quantityReserved).toBe(3);
    expect(afterConfirm.body.quantityAvailable).toBe(7);

    const cancelled = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cancelReason: 'Client a changé d’avis' })
      .expect(201);

    expect(cancelled.body.status).toBe('CANCELLED');

    const afterCancel = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(afterCancel.body.quantityReserved).toBe(0);
    expect(afterCancel.body.quantityAvailable).toBe(10);
  });

  it('refuse confirmation si stock insuffisant', async () => {
    const product = await createProductWithStock(2);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'TIKTOK_LIVE',
        tiktokLiveId: 'live-test-1',
        customerName: 'Stock insuffisant',
        items: [{ productId: product.id, quantity: 5 }],
      })
      .expect(201);

    const denied = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(400);

    expect(String(denied.body.message)).toMatch(/insuffisant/i);

    const productAfter = await request(app.getHttpServer())
      .get(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(productAfter.body.quantityReserved).toBe(0);
    expect(productAfter.body.quantityOnHand).toBe(2);
  });

  it('recherche commandes par téléphone / source / numéro', async () => {
    const phone = `07${String(Date.now()).slice(-8)}`;
    const product = await createProductWithStock(5);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'PHONE',
        customerName: 'Recherche Client',
        customerPhone: phone,
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);

    const byPhone = await request(app.getHttpServer())
      .get(`/api/v1/orders?phone=${phone}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(byPhone.body.some((o: { id: string }) => o.id === order.body.id)).toBe(
      true,
    );

    const byNumber = await request(app.getHttpServer())
      .get(`/api/v1/orders?number=${order.body.number}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(byNumber.body[0].id).toBe(order.body.id);

    const bySource = await request(app.getHttpServer())
      .get('/api/v1/orders?source=PHONE')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(bySource.body.length).toBeGreaterThan(0);
  });

  it('agent commercial ne peut pas annuler ; stock manager lit seulement', async () => {
    const product = await createProductWithStock(5);
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        source: 'PHONE',
        customerName: 'RBAC',
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/cancel`)
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ cancelReason: 'nope' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${stockToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${stockToken}`)
      .send({
        source: 'PHONE',
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(403);
  });

  it('bloque modification après confirmation', async () => {
    const product = await createProductWithStock(5);
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'PHONE',
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${order.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'ne doit pas passer' })
      .expect(400);
  });
});
