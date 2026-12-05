import {
  Body,
  Controller,
  ForbiddenException,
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
  ORDERS_CANCEL_ROLES,
  ORDERS_READ_ROLES,
  ORDERS_WRITE_ROLES,
} from '../common/roles';
import { OrdersService } from './orders.service';
import {
  CreateOrderDto,
  TransitionOrderDto,
  UpdateOrderDto,
} from './dto/order.dto';

type AuthRequest = Request & {
  user: { id: string; roles?: string[] };
};

@ApiTags('orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Roles(...ORDERS_READ_ROLES)
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'N° / client / téléphone / TikTok',
  })
  @ApiQuery({ name: 'number', required: false })
  @ApiQuery({ name: 'customerId', required: false })
  @ApiQuery({ name: 'phone', required: false })
  @ApiQuery({
    name: 'source',
    required: false,
    enum: ['PHONE', 'TIKTOK_LIVE', 'IN_STORE'],
  })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({
    name: 'dateFrom',
    required: false,
    description: 'ISO ou YYYY-MM-DD',
  })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('q') q?: string,
    @Query('number') number?: string,
    @Query('customerId') customerId?: string,
    @Query('phone') phone?: string,
    @Query('source') source?: string,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('limit') limit?: string,
  ) {
    return this.orders.list({
      q,
      number,
      customerId,
      phone,
      source,
      status,
      dateFrom,
      dateTo,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @Roles(...ORDERS_READ_ROLES)
  get(@Param('id') id: string) {
    return this.orders.get(id);
  }

  @Post()
  @Roles(...ORDERS_WRITE_ROLES)
  @ApiForbiddenResponse({ description: 'Rôle insuffisant' })
  create(@Body() dto: CreateOrderDto, @Req() req: AuthRequest) {
    return this.orders.create(dto, req.user.id);
  }

  @Patch(':id')
  @Roles(...ORDERS_WRITE_ROLES)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateOrderDto,
    @Req() req: AuthRequest,
  ) {
    return this.orders.update(id, dto, req.user.id);
  }

  @Post(':id/transition')
  @Roles(...ORDERS_WRITE_ROLES)
  transition(
    @Param('id') id: string,
    @Body() dto: TransitionOrderDto,
    @Req() req: AuthRequest,
  ) {
    if (dto.status === 'CANCELLED') {
      this.assertCancelRole(req.user.roles ?? []);
    }
    return this.orders.transition(id, dto, req.user.id);
  }

  @Post(':id/cancel')
  @Roles(...ORDERS_CANCEL_ROLES)
  cancel(
    @Param('id') id: string,
    @Body() body: { cancelReason?: string },
    @Req() req: AuthRequest,
  ) {
    return this.orders.transition(
      id,
      { status: 'CANCELLED', cancelReason: body.cancelReason },
      req.user.id,
    );
  }

  private assertCancelRole(roles: string[]) {
    const ok = ORDERS_CANCEL_ROLES.some((r) => roles.includes(r));
    if (!ok) {
      throw new ForbiddenException(
        'Annulation réservée à Super Admin / Admin / Gérant',
      );
    }
  }
}
