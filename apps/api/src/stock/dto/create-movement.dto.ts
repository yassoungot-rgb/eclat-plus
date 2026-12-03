import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MANUAL_STOCK_INPUT_TYPES } from '@eclat-plus/shared';

export class CreateStockMovementDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty({
    enum: MANUAL_STOCK_INPUT_TYPES,
    description:
      'IN / OUT / ADJUSTMENT (Prisma). DAMAGED / EXPIRED → OUT + motif dans note.',
  })
  @IsIn([...MANUAL_STOCK_INPUT_TYPES])
  type!: (typeof MANUAL_STOCK_INPUT_TYPES)[number];

  @ApiPropertyOptional({
    description: 'Quantité > 0 (requis sauf ADJUSTMENT avec targetOnHand)',
    example: 10,
  })
  @ValidateIf((o: CreateStockMovementDto) => o.type !== 'ADJUSTMENT')
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({
    description: 'Niveau cible onHand pour ADJUSTMENT (absolu)',
    example: 20,
  })
  @ValidateIf((o: CreateStockMovementDto) => o.type === 'ADJUSTMENT')
  @IsInt()
  @Min(0)
  targetOnHand?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
