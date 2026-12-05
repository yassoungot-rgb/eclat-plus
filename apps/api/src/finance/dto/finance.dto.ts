import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PAYMENT_METHODS, type PaymentMethod } from '@eclat-plus/shared';

export class RecordPaymentDto {
  @ApiProperty({ description: 'Commande à encaisser (tout-ou-rien V1)' })
  @IsString()
  orderId!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn([...PAYMENT_METHODS])
  method!: PaymentMethod;

  @ApiPropertyOptional({
    description: 'Doit égaler le total commande (V1 tout-ou-rien)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  amount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD — défaut aujourd’hui' })
  @IsOptional()
  @IsDateString()
  paidAt?: string;
}

export class CreateExpenseDto {
  @ApiProperty()
  @IsString()
  categoryId!: string;

  @ApiProperty({ description: 'Montant FCFA entier' })
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn([...PAYMENT_METHODS])
  method!: PaymentMethod;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  description!: string;

  @ApiPropertyOptional({ description: 'URL ou chemin pièce justificative' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  receiptUrl?: string;

  @ApiPropertyOptional({
    description:
      'Lier à une commande d’achat (met à jour amountPaid — un seul OUT caisse)',
  })
  @IsOptional()
  @IsString()
  purchaseId?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  spentAt?: string;
}

export class OpenCashDto {
  @ApiProperty({ description: 'Solde d’ouverture FCFA' })
  @IsInt()
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  businessDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class CreateCashTxDto {
  @ApiProperty({ enum: ['IN', 'OUT'] })
  @IsIn(['IN', 'OUT'])
  type!: 'IN' | 'OUT';

  @ApiProperty()
  @IsInt()
  @Min(1)
  amount!: number;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn([...PAYMENT_METHODS])
  method?: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  businessDate?: string;
}

export class CloseDayDto {
  @ApiPropertyOptional({ description: 'YYYY-MM-DD — défaut aujourd’hui' })
  @IsOptional()
  @IsDateString()
  businessDate?: string;

  @ApiProperty({ description: 'Solde compté en caisse (espèces + contrôle)' })
  @IsInt()
  @Min(0)
  countedBalance!: number;

  @ApiPropertyOptional({ description: 'Commentaire obligatoire si écart ≠ 0' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
