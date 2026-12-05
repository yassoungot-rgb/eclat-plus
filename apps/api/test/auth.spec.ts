import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Auth (e2e-ish)', () => {
  let app: INestApplication<App>;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('login ok avec Super Admin seed', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);

    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.username).toBe(username);
    expect(res.body.user.roles).toContain('SUPER_ADMIN');
  });

  it('login refuse un mauvais mot de passe', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password: 'mauvais-mot-de-passe' })
      .expect(401);
  });

  it('route protégée sans JWT → 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('route protégée avec JWT → 200', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);

    expect(res.body.username).toBe(username);
  });
});
