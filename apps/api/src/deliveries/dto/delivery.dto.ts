import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  type OrderStatus,
  type PaymentMethod,
} from '@eclat-plus/shared';

export class AssignDeliveriesDto {
  @ApiProperty({
    type: [String],
    description: 'IDs commandes READY_FOR_DELIVERY (plusieurs / livreur)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  orderIds!: string[];

  @ApiProperty({ description: 'User ID du livreur (rôle DELIVERY)' })
  @IsString()
  @IsNotEmpty()
  courierUserId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TransitionDeliveryDto {
  @ApiProperty({
    enum: ORDER_STATUSES,
    description:
      'ASSIGNED | OUT_FOR_DELIVERY | DELIVERED | DELIVERY_FAILED | RETURNED_TO_STORE | CANCELLED | READY_FOR_DELIVERY',
  })
  @IsEnum(ORDER_STATUSES)
  status!: OrderStatus;

  @ApiPropertyOptional({ description: 'Observation / motif échec' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Montant encaissé terrain (FCFA) — typiquement à la livraison',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  collectedAmount?: number;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsEnum(PAYMENT_METHODS)
  paymentMethod?: PaymentMethod;
}

export class CollectPaymentDto {
  @ApiProperty({ example: 25000, description: 'Montant encaissé FCFA' })
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsEnum(PAYMENT_METHODS)
  method!: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class RemittanceRequestDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'IDs DeliveryPayment à déclarer ; omit = tous les encaissements non remis du livreur',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  deliveryPaymentIds?: string[];
}

export class RemittanceConfirmDto {
  @ApiProperty({
    type: [String],
    description: 'IDs DeliveryPayment avec demande en attente',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  deliveryPaymentIds!: string[];
}
