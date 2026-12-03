import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Catalogue & stocks (Phase 3)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let deliveryToken: string;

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

    const deliveryLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_DELIVERY_USERNAME || 'livreur',
        password: process.env.SEED_DELIVERY_PASSWORD || 'livreur123',
      })
      .expect(200);
    deliveryToken = deliveryLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée un produit (CRUD)', async () => {
    const sku = `TST-${Date.now()}`;
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: 'Produit test Phase 3',
        salePrice: 5000,
        costPrice: 2000,
        lowStockThreshold: 3,
        unit: 'unité',
      })
      .expect(201);

    expect(res.body.sku).toBe(sku);
    expect(res.body.quantityOnHand).toBe(0);
    expect(res.body.quantityReserved).toBe(0);
    expect(res.body.quantityAvailable).toBe(0);
  });

  it('entrée stock augmente quantityOnHand / available', async () => {
    const sku = `IN-${Date.now()}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sku, name: 'Entrée stock test', salePrice: 1000 })
      .expect(201);

    const mov = await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId: created.body.id,
        type: 'IN',
        quantity: 10,
        note: 'Réception test',
      })
      .expect(201);

    expect(mov.body.product.quantityOnHand).toBe(10);
    expect(mov.body.product.quantityAvailable).toBe(10);
    expect(mov.body.movement.type).toBe('IN');
    expect(mov.body.movement.previousOnHand).toBe(0);
    expect(mov.body.movement.newOnHand).toBe(10);
  });

  it('sortie refusée si stock insuffisant', async () => {
    const sku = `OUT-${Date.now()}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sku, name: 'Sortie insuffisante', salePrice: 1000 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId: created.body.id,
        type: 'IN',
        quantity: 2,
      })
      .expect(201);

    const denied = await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId: created.body.id,
        type: 'OUT',
        quantity: 5,
      })
      .expect(400);

    expect(String(denied.body.message)).toMatch(/insuffisant/i);

    const product = await request(app.getHttpServer())
      .get(`/api/v1/products/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(product.body.quantityOnHand).toBe(2);
  });

  it('alerte sous seuil après baisse de stock', async () => {
    const sku = `ALR-${Date.now()}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: 'Alerte seuil test',
        salePrice: 3000,
        lowStockThreshold: 5,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: created.body.id, type: 'IN', quantity: 4 })
      .expect(201);

    const alerts = await request(app.getHttpServer())
      .get('/api/v1/stock/alerts')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const found = alerts.body.lowStock.find(
      (p: { id: string }) => p.id === created.body.id,
    );
    expect(found).toBeTruthy();
    expect(found.isLowStock).toBe(true);
    expect(found.quantityAvailable).toBe(4);
  });

  it('livreur → 403 sur mouvement stock', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/stock/movements')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        productId: 'whatever',
        type: 'IN',
        quantity: 1,
      })
      .expect(403);
  });
});
