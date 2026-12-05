import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CATALOG_READ_ROLES, CATALOG_WRITE_ROLES } from '../common/roles';
import { ProductsService } from './products.service';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Roles(...CATALOG_READ_ROLES)
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'brandId', required: false })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'lowStock', required: false, type: Boolean })
  list(
    @Query('q') q?: string,
    @Query('categoryId') categoryId?: string,
    @Query('brandId') brandId?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('lowStock') lowStock?: string,
  ) {
    return this.products.list({
      q,
      categoryId,
      brandId,
      activeOnly: activeOnly === 'true' || activeOnly === '1',
      lowStock: lowStock === 'true' || lowStock === '1',
    });
  }

  @Get(':id')
  @Roles(...CATALOG_READ_ROLES)
  get(@Param('id') id: string) {
    return this.products.get(id);
  }

  @Post()
  @Roles(...CATALOG_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateProductDto, @Req() req: AuthRequest) {
    return this.products.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @Req() req: AuthRequest,
  ) {
    return this.products.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.products.remove(id, req.user.id);
  }
}
