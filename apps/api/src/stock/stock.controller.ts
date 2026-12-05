import {
  Body,
  Controller,
  Get,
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
import { StockMovementType } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { STOCK_READ_ROLES, STOCK_WRITE_ROLES } from '../common/roles';
import { CreateStockMovementDto } from './dto/create-movement.dto';
import { StockService } from './stock.service';

type AuthRequest = Request & { user: { id: string } };

@ApiTags('stock')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('movements')
  @Roles(...STOCK_READ_ROLES)
  @ApiQuery({ name: 'productId', required: false })
  @ApiQuery({ name: 'type', required: false, enum: StockMovementType })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listMovements(
    @Query('productId') productId?: string,
    @Query('type') type?: StockMovementType,
    @Query('limit') limit?: string,
  ) {
    return this.stock.listMovements({
      productId,
      type,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('alerts')
  @Roles(...STOCK_READ_ROLES)
  listAlerts() {
    return this.stock.listAlerts();
  }

  @Post('movements')
  @Roles(...STOCK_WRITE_ROLES)
  @ApiForbiddenResponse({
    description: 'Réservé Super Admin / Admin / Stock Manager',
  })
  createMovement(
    @Body() dto: CreateStockMovementDto,
    @Req() req: AuthRequest,
  ) {
    return this.stock.createMovement(dto, req.user.id);
  }
}
