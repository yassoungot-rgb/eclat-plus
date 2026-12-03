import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Users & Audit (Phase 9–10)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let salesToken: string;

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

    const salesLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: process.env.SEED_SALES_USERNAME || 'vendeur',
        password: process.env.SEED_SALES_PASSWORD || 'vendeur123',
      })
      .expect(200);
    salesToken = salesLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('journalise LOGIN_FAIL', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password: 'mauvais-mot-de-passe-xyz' })
      .expect(401);

    const audit = await request(app.getHttpServer())
      .get('/api/v1/audit?action=LOGIN_FAIL&limit=5')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(audit.body.total).toBeGreaterThan(0);
    expect(audit.body.items[0].action).toBe('LOGIN_FAIL');
  });

  it('Admin crée un user, assigne un rôle, désactive — vendeur 403', async () => {
    const uname = `u${Date.now().toString().slice(-8)}`;
    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Agent',
        username: uname,
        password: 'password123',
        roles: ['SALES_AGENT'],
      })
      .expect(201);

    expect(created.body.username).toBe(uname);
    expect(created.body.roles.map((r: { code: string }) => r.code)).toContain(
      'SALES_AGENT',
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roles: ['STOCK_MANAGER'] })
      .expect(200);

    const deactivated = await request(app.getHttpServer())
      .post(`/api/v1/users/${created.body.id}/deactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(deactivated.body.isActive).toBe(false);

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        name: 'Hack',
        username: `h${Date.now()}`,
        password: 'password123',
        roles: ['ADMIN'],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit')
      .set('Authorization', `Bearer ${salesToken}`)
      .expect(403);
  });

  it('refuse DTO users non whitelistés', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'X',
        username: `bad${Date.now()}`,
        password: 'password123',
        roles: ['SALES_AGENT'],
        isSuperSecret: true,
      })
      .expect(400);
  });
});
