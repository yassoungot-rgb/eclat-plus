import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const prefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(prefix);

  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) ?? true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('ECLAT-PLUS API')
    .setDescription(
      'API de gestion boutique cosmétique ECLAT-PLUS (Côte d’Ivoire). Montants en FCFA entiers.',
    )
    .setVersion('0.7.0')
    .addBearerAuth()
    .addTag('auth')
    .addTag('health')
    .addTag('categories')
    .addTag('brands')
    .addTag('products')
    .addTag('stock')
    .addTag('customers')
    .addTag('orders')
    .addTag('finance')
    .addTag('reports')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.API_PORT || 3001);
  // 0.0.0.0 : joignable depuis le téléphone sur le LAN (pas seulement localhost)
  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`ECLAT-PLUS API http://0.0.0.0:${port}/${prefix}`);
  // eslint-disable-next-line no-console
  console.log(`Swagger      http://localhost:${port}/api/docs`);
}

bootstrap();
