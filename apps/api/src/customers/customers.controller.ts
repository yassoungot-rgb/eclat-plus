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
  CUSTOMERS_READ_ROLES,
  CUSTOMERS_WRITE_ROLES,
} from '../common/roles';
import { CustomersService } from './customers.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('customers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @Roles(...CUSTOMERS_READ_ROLES)
  @ApiQuery({ name: 'q', required: false, description: 'Nom, téléphone, email' })
  @ApiQuery({
    name: 'phone',
    required: false,
    description: 'Recherche téléphone exacte partielle',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('q') q?: string,
    @Query('phone') phone?: string,
    @Query('limit') limit?: string,
  ) {
    return this.customers.list({
      q,
      phone,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @Roles(...CUSTOMERS_READ_ROLES)
  get(@Param('id') id: string) {
    return this.customers.get(id);
  }

  @Post()
  @Roles(...CUSTOMERS_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateCustomerDto, @Req() req: AuthRequest) {
    return this.customers.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...CUSTOMERS_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: AuthRequest,
  ) {
    return this.customers.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @Roles(...CUSTOMERS_WRITE_ROLES)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.customers.remove(id, req.user.id);
  }
}
