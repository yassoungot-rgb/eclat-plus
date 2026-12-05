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
import {
  SUPPLIERS_READ_ROLES,
  SUPPLIERS_WRITE_ROLES,
} from '../common/roles';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('suppliers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @Roles(...SUPPLIERS_READ_ROLES)
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'activeOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('q') q?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('limit') limit?: string,
  ) {
    return this.suppliers.list({
      q,
      activeOnly: activeOnly === 'true' || activeOnly === '1',
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @Roles(...SUPPLIERS_READ_ROLES)
  get(@Param('id') id: string) {
    return this.suppliers.get(id);
  }

  @Post()
  @Roles(...SUPPLIERS_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateSupplierDto, @Req() req: AuthRequest) {
    return this.suppliers.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...SUPPLIERS_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: AuthRequest,
  ) {
    return this.suppliers.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @Roles(...SUPPLIERS_WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.suppliers.remove(id, req.user.id);
  }
}
