import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CATALOG_READ_ROLES, CATALOG_WRITE_ROLES } from '../common/roles';
import { BrandsService } from './brands.service';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('brands')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('brands')
export class BrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  @Roles(...CATALOG_READ_ROLES)
  list() {
    return this.brands.list();
  }

  @Get(':id')
  @Roles(...CATALOG_READ_ROLES)
  get(@Param('id') id: string) {
    return this.brands.get(id);
  }

  @Post()
  @Roles(...CATALOG_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateBrandDto, @Req() req: AuthRequest) {
    return this.brands.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBrandDto,
    @Req() req: AuthRequest,
  ) {
    return this.brands.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @Roles(...CATALOG_WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.brands.remove(id, req.user.id);
  }
}
