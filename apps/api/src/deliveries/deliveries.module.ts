import { Module } from '@nestjs/common';
import {
  CourierController,
  DeliveriesController,
} from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';

@Module({
  controllers: [DeliveriesController, CourierController],
  providers: [DeliveriesService],
  exports: [DeliveriesService],
})
export class DeliveriesModule {}
