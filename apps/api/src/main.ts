import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const prefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(prefix);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) ?? true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('ECLAT-PLUS API')
    .setDescription(
      [
        'API de gestion boutique cosmétique ECLAT-PLUS (Côte d’Ivoire). Montants en FCFA entiers.',
        '',
        'Auth V1 : JWT access pur (pas de refresh / table sessions). Durée : JWT_EXPIRES_IN (défaut 8h).',
        'Logout = audit uniquement ; révocation immédiate via désactivation utilisateur (`isActive=false`).',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('auth')
    .addTag('health')
    .addTag('users')
    .addTag('audit')
    .addTag('categories')
    .addTag('brands')
    .addTag('products')
    .addTag('stock')
    .addTag('customers')
    .addTag('orders')
    .addTag('finance')
    .addTag('reports')
    .addTag('suppliers')
    .addTag('purchases')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.API_PORT || 3001);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`ECLAT-PLUS API http://localhost:${port}/${prefix}`);
  // eslint-disable-next-line no-console
  console.log(`Swagger      http://localhost:${port}/api/docs`);
}

bootstrap();
