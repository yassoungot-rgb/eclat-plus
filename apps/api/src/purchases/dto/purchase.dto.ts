import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PAYMENT_METHODS, type PaymentMethod } from '@eclat-plus/shared';

export class PurchaseItemInputDto {
  @ApiProperty()
  @IsString()
  productId!: string;

  @ApiProperty({ description: 'Quantité commandée / reçue' })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ description: 'Prix d’achat unitaire FCFA' })
  @IsInt()
  @Min(0)
  unitCost!: number;
}

export class CreatePurchaseDto {
  @ApiProperty()
  @IsString()
  supplierId!: string;

  @ApiProperty({ type: [PurchaseItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items!: PurchaseItemInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Passer directement en ORDERED après création',
  })
  @IsOptional()
  @IsBoolean()
  markOrdered?: boolean;
}

export class UpdatePurchaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supplierId?: string;

  @ApiPropertyOptional({ type: [PurchaseItemInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items?: PurchaseItemInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ReceivePurchaseDto {
  @ApiPropertyOptional({ description: 'Note de réception' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD — défaut maintenant' })
  @IsOptional()
  @IsDateString()
  receivedAt?: string;
}

export class PayPurchaseDto {
  @ApiProperty({ description: 'Montant payé FCFA' })
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn([...PAYMENT_METHODS])
  method!: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'Enregistrer aussi une dépense caisse liée (anti double comptage : un seul OUT par paiement)',
  })
  @IsOptional()
  @IsBoolean()
  recordExpense?: boolean;

  @ApiPropertyOptional({
    description: 'Catégorie dépense (requis si recordExpense) — typiquement Achats',
  })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  receiptUrl?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  paidAt?: string;
}
