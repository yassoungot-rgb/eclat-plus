import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Rapports & exports (Phase 7)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let stockToken: string;
  let accountantToken: string;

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

    const stockLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_STOCK_USERNAME || 'stock',
        password: process.env.SEED_STOCK_PASSWORD || 'stock123',
      })
      .expect(200);
    stockToken = stockLogin.body.accessToken;

    const accountantLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_ACCOUNTANT_USERNAME || 'comptable',
        password: process.env.SEED_ACCOUNTANT_PASSWORD || 'comptable123',
      })
      .expect(200);
    accountantToken = accountantLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  async function seedSaleReceipt() {
    const sku = `REP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const product = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku,
        name: `Produit rapport ${sku}`,
        salePrice: 15000,
        costPrice: 6000,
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
        name: 'Client Rapport',
        phone: `07${String(Date.now()).slice(-8)}`,
      })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        source: 'IN_STORE',
        customerId: customer.body.id,
        items: [{ productId: product.body.id, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/transition`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/finance/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderId: order.body.id, method: 'CASH' })
      .expect(201);

    return { orderTotal: order.body.total as number, productId: product.body.id };
  }

  it('RBAC : stock 403, comptable OK meta', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/reports/meta')
      .set('Authorization', `Bearer ${stockToken}`)
      .expect(403);

    const meta = await request(app.getHttpServer())
      .get('/api/v1/reports/meta')
      .set('Authorization', `Bearer ${accountantToken}`)
      .expect(200);

    expect(meta.body.kinds.length).toBeGreaterThanOrEqual(8);
    expect(meta.body.formats).toEqual(
      expect.arrayContaining(['pdf', 'xlsx', 'json']),
    );
  });

  it('bilan JSON cohérent avec dashboard + export PDF/Excel non vides', async () => {
    const seeded = await seedSaleReceipt();
    const today = new Date().toISOString().slice(0, 10);

    const dashboard = await request(app.getHttpServer())
      .get(`/api/v1/dashboard?dateFrom=${today}&dateTo=${today}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const bilan = await request(app.getHttpServer())
      .get(
        `/api/v1/reports?type=bilan&period=day&dateFrom=${today}&dateTo=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(bilan.body.type).toBe('bilan');
    expect(bilan.body.data.totaux.ca).toBe(dashboard.body.ca.total);
    expect(bilan.body.data.totaux.encaissements).toBe(
      dashboard.body.encaissements.total,
    );
    expect(bilan.body.data.totaux.depenses).toBe(
      dashboard.body.depenses.total,
    );
    expect(bilan.body.data.totaux.resultat).toBe(
      dashboard.body.encaissements.total - dashboard.body.depenses.total,
    );
    expect(bilan.body.data.totaux.encaissements).toBeGreaterThanOrEqual(
      seeded.orderTotal,
    );

    const binaryParser = (
      res: { on: (ev: string, cb: (chunk?: Buffer) => void) => void },
      callback: (err: Error | null, body: Buffer) => void,
    ) => {
      const data: Buffer[] = [];
      res.on('data', (chunk) => data.push(chunk as Buffer));
      res.on('end', () => callback(null, Buffer.concat(data)));
    };

    const pdf = await request(app.getHttpServer())
      .get(
        `/api/v1/reports/export?type=bilan&format=pdf&period=day&dateFrom=${today}&dateTo=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);

    expect(pdf.headers['content-type']).toMatch(/pdf/);
    const pdfBuf = pdf.body as Buffer;
    expect(pdfBuf.length).toBeGreaterThan(100);
    expect(pdfBuf.subarray(0, 4).toString('utf8')).toBe('%PDF');

    const xlsx = await request(app.getHttpServer())
      .get(
        `/api/v1/reports/export?type=bilan&format=xlsx&period=day&dateFrom=${today}&dateTo=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser)
      .expect(200);

    expect(xlsx.headers['content-type']).toMatch(/spreadsheetml|octet-stream/);
    const xlsxBuf = xlsx.body as Buffer;
    expect(xlsxBuf.length).toBeGreaterThan(100);
    // ZIP/XLSX magic
    expect(xlsxBuf[0]).toBe(0x50); // P
    expect(xlsxBuf[1]).toBe(0x4b); // K

    // Totaux Excel : le JSON source reste la référence
    const ventes = await request(app.getHttpServer())
      .get(
        `/api/v1/reports?type=ventes&period=day&dateFrom=${today}&dateTo=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(ventes.body.data.totaux.ca).toBe(dashboard.body.ca.total);
  });

  it('stocks + impayés + top_produits accessibles', async () => {
    const stocks = await request(app.getHttpServer())
      .get('/api/v1/reports?type=stocks&period=month')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(stocks.body.data.totaux.products).toBeGreaterThan(0);

    const unpaid = await request(app.getHttpServer())
      .get('/api/v1/reports?type=impayes')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(typeof unpaid.body.data.totaux.amount).toBe('number');

    const today = new Date().toISOString().slice(0, 10);
    const top = await request(app.getHttpServer())
      .get(
        `/api/v1/reports?type=top_produits&period=month&dateFrom=${today}&dateTo=${today}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Array.isArray(top.body.data.rows)).toBe(true);
  });
});
