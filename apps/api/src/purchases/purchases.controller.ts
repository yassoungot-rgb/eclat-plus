import {
  Body,
  Controller,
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
  PURCHASES_PAY_ROLES,
  PURCHASES_READ_ROLES,
  PURCHASES_WRITE_ROLES,
} from '../common/roles';
import { PurchasesService } from './purchases.service';
import {
  CreatePurchaseDto,
  PayPurchaseDto,
  ReceivePurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchase.dto';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('purchases')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get()
  @Roles(...PURCHASES_READ_ROLES)
  @ApiQuery({ name: 'supplierId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'unpaidOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('supplierId') supplierId?: string,
    @Query('status') status?: string,
    @Query('unpaidOnly') unpaidOnly?: string,
    @Query('limit') limit?: string,
  ) {
    return this.purchases.list({
      supplierId,
      status,
      unpaidOnly: unpaidOnly === 'true' || unpaidOnly === '1',
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('debts')
  @Roles(...PURCHASES_READ_ROLES)
  debts() {
    return this.purchases.debtsSummary();
  }

  @Get(':id')
  @Roles(...PURCHASES_READ_ROLES)
  get(@Param('id') id: string) {
    return this.purchases.get(id);
  }

  @Post()
  @Roles(...PURCHASES_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreatePurchaseDto, @Req() req: AuthRequest) {
    return this.purchases.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...PURCHASES_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseDto,
    @Req() req: AuthRequest,
  ) {
    return this.purchases.update(id, dto, req.user.id);
  }

  @Post(':id/order')
  @Roles(...PURCHASES_WRITE_ROLES)
  markOrdered(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.purchases.markOrdered(id, req.user.id);
  }

  @Post(':id/receive')
  @Roles(...PURCHASES_WRITE_ROLES)
  receive(
    @Param('id') id: string,
    @Body() dto: ReceivePurchaseDto,
    @Req() req: AuthRequest,
  ) {
    return this.purchases.receive(id, dto ?? {}, req.user.id);
  }

  @Post(':id/cancel')
  @Roles(...PURCHASES_WRITE_ROLES)
  cancel(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.purchases.cancel(id, req.user.id);
  }

  @Post(':id/payments')
  @Roles(...PURCHASES_PAY_ROLES)
  pay(
    @Param('id') id: string,
    @Body() dto: PayPurchaseDto,
    @Req() req: AuthRequest,
  ) {
    return this.purchases.pay(id, dto, req.user.id);
  }
}
