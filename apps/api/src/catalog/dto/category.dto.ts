import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Soins visage' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'soins-visage' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}
