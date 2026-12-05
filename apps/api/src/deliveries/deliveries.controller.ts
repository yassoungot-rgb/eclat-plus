import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  DELIVERIES_MANAGE_ROLES,
  DELIVERIES_REMIT_CONFIRM_ROLES,
  DELIVERIES_REPORT_ROLES,
  DELIVERIES_RUN_ROLES,
} from '../common/roles';
import { DeliveriesService } from './deliveries.service';
import {
  AssignDeliveriesDto,
  CollectPaymentDto,
  RemittanceConfirmDto,
  RemittanceRequestDto,
  TransitionDeliveryDto,
} from './dto/delivery.dto';

type AuthRequest = Request & {
  user: { id: string; roles?: string[] };
};

@ApiTags('deliveries')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get()
  @Roles(...DELIVERIES_MANAGE_ROLES, ...DELIVERIES_REPORT_ROLES)
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'courierUserId', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('status') status?: string,
    @Query('courierUserId') courierUserId?: string,
    @Query('q') q?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('limit') limit?: string,
  ) {
    return this.deliveries.list({
      status,
      courierUserId,
      q,
      dateFrom,
      dateTo,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('couriers')
  @Roles(...DELIVERIES_MANAGE_ROLES)
  @ApiOperation({ summary: 'Liste des livreurs actifs' })
  listCouriers() {
    return this.deliveries.listCouriers();
  }

  @Get('reports/daily')
  @Roles(...DELIVERIES_REPORT_ROLES)
  @ApiOperation({
    summary:
      'Rapport journalier par livreur (affectées, réussies, échecs, ventes, encaissé, frais, reversé, reste)',
  })
  @ApiQuery({ name: 'date', required: false, description: 'YYYY-MM-DD' })
  @ApiQuery({ name: 'courierUserId', required: false })
  dailyReport(
    @Query('date') date?: string,
    @Query('courierUserId') courierUserId?: string,
  ) {
    return this.deliveries.dailyReport({ date, courierUserId });
  }

  @Get('remittances/pending')
  @Roles(...DELIVERIES_REMIT_CONFIRM_ROLES)
  @ApiOperation({ summary: 'Demandes de reversement en attente de confirmation' })
  @ApiQuery({ name: 'courierUserId', required: false })
  pendingRemittances(@Query('courierUserId') courierUserId?: string) {
    return this.deliveries.listPendingRemittances(courierUserId);
  }

  @Post('remittances/confirm')
  @Roles(...DELIVERIES_REMIT_CONFIRM_ROLES)
  @ApiOperation({
    summary:
      'Confirmer un reversement livreur → entrée caisse REMITTANCE (pas de double CA)',
  })
  confirmRemittance(
    @Body() dto: RemittanceConfirmDto,
    @Req() req: AuthRequest,
  ) {
    return this.deliveries.confirmRemittance(dto, req.user.id);
  }

  @Post('assign')
  @Roles(...DELIVERIES_MANAGE_ROLES)
  @ApiOperation({
    summary: 'Affecter une ou plusieurs commandes prêtes à un livreur',
  })
  assign(@Body() dto: AssignDeliveriesDto, @Req() req: AuthRequest) {
    return this.deliveries.assign(dto, req.user.id);
  }

  @Get(':id')
  @Roles(...DELIVERIES_MANAGE_ROLES, ...DELIVERIES_REPORT_ROLES)
  get(@Param('id') id: string) {
    return this.deliveries.get(id);
  }

  @Post(':id/transition')
  @Roles(...DELIVERIES_MANAGE_ROLES, ...DELIVERIES_RUN_ROLES)
  transition(
    @Param('id') id: string,
    @Body() dto: TransitionDeliveryDto,
    @Req() req: AuthRequest,
  ) {
    return this.deliveries.transition(
      id,
      dto,
      req.user.id,
      req.user.roles ?? [],
    );
  }

  @Post(':id/collect')
  @Roles(...DELIVERIES_MANAGE_ROLES, ...DELIVERIES_RUN_ROLES)
  collect(
    @Param('id') id: string,
    @Body() dto: CollectPaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.deliveries.collect(
      id,
      dto,
      req.user.id,
      req.user.roles ?? [],
    );
  }
}

@ApiTags('courier')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('courier')
export class CourierController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get('missions')
  @Roles(...DELIVERIES_RUN_ROLES)
  @ApiOperation({ summary: 'Missions du livreur connecté' })
  @ApiQuery({ name: 'date', required: false })
  myMissions(@Req() req: AuthRequest, @Query('date') date?: string) {
    return this.deliveries.myMissions(req.user.id, { date });
  }

  @Get('missions/:id')
  @Roles(...DELIVERIES_RUN_ROLES)
  myMission(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.deliveries.myMission(id, req.user.id);
  }

  @Post('missions/:id/status')
  @Roles(...DELIVERIES_RUN_ROLES)
  @ApiOperation({ summary: 'Mettre à jour le statut d’une mission' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: TransitionDeliveryDto,
    @Req() req: AuthRequest,
  ) {
    const mission = await this.deliveries.myMission(id, req.user.id);
    return this.deliveries.transition(
      mission.deliveryId,
      dto,
      req.user.id,
      req.user.roles ?? [],
    );
  }

  @Post('missions/:id/collect')
  @Roles(...DELIVERIES_RUN_ROLES)
  async collect(
    @Param('id') id: string,
    @Body() dto: CollectPaymentDto,
    @Req() req: AuthRequest,
  ) {
    const mission = await this.deliveries.myMission(id, req.user.id);
    return this.deliveries.collect(
      mission.deliveryId,
      dto,
      req.user.id,
      req.user.roles ?? [],
    );
  }

  @Get('collections')
  @Roles(...DELIVERIES_RUN_ROLES)
  @ApiOperation({ summary: 'Encaissements du livreur + soldes à reverser' })
  collections(@Req() req: AuthRequest) {
    return this.deliveries.myPendingCollections(req.user.id);
  }

  @Post('remittance/request')
  @Roles(...DELIVERIES_RUN_ROLES)
  @ApiOperation({
    summary: 'Déclarer une demande de reversement (confirmation admin requise)',
  })
  requestRemittance(
    @Body() dto: RemittanceRequestDto,
    @Req() req: AuthRequest,
  ) {
    return this.deliveries.requestRemittance(req.user.id, dto);
  }
}
