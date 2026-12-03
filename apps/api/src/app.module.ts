import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { CatalogModule } from './catalog/catalog.module';
import { StockModule } from './stock/stock.module';
import { CustomersModule } from './customers/customers.module';
import { OrdersModule } from './orders/orders.module';
import { DeliveriesModule } from './deliveries/deliveries.module';
import { FinanceModule } from './finance/finance.module';
import { ReportsModule } from './reports/reports.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { PurchasesModule } from './purchases/purchases.module';
import { UsersModule } from './users/users.module';
import { AuditModule } from './audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', '../../prisma/.env'],
    }),
    ThrottlerModule.forRoot([
      {
        // Limite globale large ; le login est plus strict via @Throttle sur AuthController
        name: 'default',
        ttl: 60_000,
        limit: Number(process.env.THROTTLE_LIMIT || 600),
      },
    ]),
    PrismaModule,
    AuthModule,
    HealthModule,
    CatalogModule,
    StockModule,
    CustomersModule,
    OrdersModule,
    DeliveriesModule,
    FinanceModule,
    ReportsModule,
    SuppliersModule,
    PurchasesModule,
    UsersModule,
    AuditModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
