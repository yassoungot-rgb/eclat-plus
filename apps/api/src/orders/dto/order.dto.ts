import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ORDER_SOURCES,
  ORDER_STATUSES,
  PAYMENT_STATUSES_V1,
  type OrderSource,
  type OrderStatus,
  type PaymentStatus,
} from '@eclat-plus/shared';

export class OrderItemInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({
    description: 'Override prix unitaire FCFA (sinon prix produit)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ example: 0, description: 'Remise ligne FCFA' })
  @IsOptional()
  @IsInt()
  @Min(0)
  discount?: number;
}

export class CreateOrderDto {
  @ApiProperty({ enum: ORDER_SOURCES })
  @IsEnum(ORDER_SOURCES)
  source!: OrderSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional({ example: 'Aminata Koné' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @ApiPropertyOptional({ example: '0707123456' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  customerPhone?: string;

  @ApiPropertyOptional({ example: 0, description: 'Remise globale FCFA' })
  @IsOptional()
  @IsInt()
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ example: 1500, description: 'Frais livraison FCFA' })
  @IsOptional()
  @IsInt()
  @Min(0)
  deliveryFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresDelivery?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryAddress?: string;

  @ApiPropertyOptional({ example: 'Cocody', description: 'Commune' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryCity?: string;

  @ApiPropertyOptional({ example: 'Riviera 2', description: 'Quartier' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryDistrict?: string;

  @ApiPropertyOptional({ description: 'Id live TikTok (optionnel)' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tiktokLiveId?: string;

  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];
}

export class UpdateOrderDto {
  @ApiPropertyOptional({ enum: ORDER_SOURCES })
  @IsOptional()
  @IsEnum(ORDER_SOURCES)
  source?: OrderSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  customerPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  deliveryFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresDelivery?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryCity?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryDistrict?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tiktokLiveId?: string | null;

  @ApiPropertyOptional({
    enum: PAYMENT_STATUSES_V1,
    description: 'V1 tout-ou-rien : UNPAID | PAID uniquement',
  })
  @IsOptional()
  @IsEnum(PAYMENT_STATUSES_V1)
  paymentStatus?: Extract<PaymentStatus, 'UNPAID' | 'PAID'>;

  @ApiPropertyOptional({ type: [OrderItemInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items?: OrderItemInputDto[];
}

export class TransitionOrderDto {
  @ApiProperty({
    enum: ORDER_STATUSES,
    example: 'CONFIRMED',
  })
  @IsEnum(ORDER_STATUSES)
  status!: OrderStatus;

  @ApiPropertyOptional({ description: 'Motif d’annulation si CANCELLED' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cancelReason?: string;
}
