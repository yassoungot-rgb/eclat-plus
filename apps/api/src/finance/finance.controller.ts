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
  DASHBOARD_READ_ROLES,
  FINANCE_CLOSE_ROLES,
  FINANCE_READ_ROLES,
  FINANCE_WRITE_ROLES,
} from '../common/roles';
import {
  CloseDayDto,
  CreateCashTxDto,
  CreateExpenseDto,
  OpenCashDto,
  RecordPaymentDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';

type AuthRequest = Request & {
  user: { id: string; roles?: string[] };
};

@ApiTags('finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  // ─── Dashboard ────────────────────────────────────────────────────────────

  @Get('dashboard')
  @Roles(...DASHBOARD_READ_ROLES)
  @ApiOperation({
    summary:
      'Tableau de bord réel (CA payé/livré, encaissements, caisse, stocks) — pas de mock',
  })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  dashboard(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.finance.dashboard({ dateFrom, dateTo });
  }

  // ─── Paiements / créances ─────────────────────────────────────────────────

  @Get('finance/payments')
  @Roles(...FINANCE_READ_ROLES)
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'method', required: false })
  @ApiQuery({ name: 'kind', required: false })
  @ApiQuery({ name: 'orderId', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listPayments(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('method') method?: string,
    @Query('kind') kind?: string,
    @Query('orderId') orderId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.finance.listPayments({
      dateFrom,
      dateTo,
      method,
      kind,
      orderId,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('finance/payments/unpaid')
  @Roles(...FINANCE_READ_ROLES)
  @ApiOperation({ summary: 'Créances — commandes non payées (≠ recettes)' })
  listUnpaid(@Query('limit') limit?: string) {
    return this.finance.listUnpaid({
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('finance/payments')
  @Roles(...FINANCE_WRITE_ROLES)
  @ApiOperation({
    summary:
      'Encaisser une commande (SALE_RECEIPT + entrée caisse) — tout-ou-rien V1',
  })
  recordPayment(@Body() dto: RecordPaymentDto, @Req() req: AuthRequest) {
    return this.finance.recordPayment(dto, req.user.id);
  }

  // ─── Dépenses ─────────────────────────────────────────────────────────────

  @Get('finance/expense-categories')
  @Roles(...FINANCE_READ_ROLES)
  listExpenseCategories() {
    return this.finance.listExpenseCategories();
  }

  @Get('finance/expenses')
  @Roles(...FINANCE_READ_ROLES)
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listExpenses(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('categoryId') categoryId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.finance.listExpenses({
      dateFrom,
      dateTo,
      categoryId,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('finance/expenses')
  @Roles(...FINANCE_WRITE_ROLES)
  createExpense(@Body() dto: CreateExpenseDto, @Req() req: AuthRequest) {
    return this.finance.createExpense(dto, req.user.id);
  }

  // ─── Caisse ───────────────────────────────────────────────────────────────

  @Get('finance/cash')
  @Roles(...FINANCE_READ_ROLES)
  @ApiOperation({ summary: 'État caisse du jour (bilan A–E preview)' })
  @ApiQuery({ name: 'date', required: false })
  cashStatus(@Query('date') date?: string) {
    return this.finance.getCashStatus(date);
  }

  @Get('finance/cash/transactions')
  @Roles(...FINANCE_READ_ROLES)
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listCashTx(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.finance.listCashTransactions({
      dateFrom,
      dateTo,
      type,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('finance/cash/open')
  @Roles(...FINANCE_WRITE_ROLES)
  @ApiOperation({ summary: 'Ouverture de caisse (A)' })
  openCash(@Body() dto: OpenCashDto, @Req() req: AuthRequest) {
    return this.finance.openCash(dto, req.user.id);
  }

  @Post('finance/cash/transactions')
  @Roles(...FINANCE_WRITE_ROLES)
  @ApiOperation({ summary: 'Entrée / sortie manuelle caisse' })
  createCashTx(@Body() dto: CreateCashTxDto, @Req() req: AuthRequest) {
    return this.finance.createManualCashTx(dto, req.user.id);
  }

  // ─── Clôtures ─────────────────────────────────────────────────────────────

  @Get('finance/closings/preview')
  @Roles(...FINANCE_READ_ROLES)
  @ApiOperation({ summary: 'Prévisualiser bilan A–E avant clôture' })
  @ApiQuery({ name: 'date', required: false })
  preview(@Query('date') date?: string) {
    return this.finance.previewClosing(date);
  }

  @Post('finance/closings')
  @Roles(...FINANCE_CLOSE_ROLES)
  @ApiOperation({
    summary: 'Clôturer la journée (verrouille paiements / dépenses / caisse)',
  })
  closeDay(@Body() dto: CloseDayDto, @Req() req: AuthRequest) {
    return this.finance.closeDay(dto, req.user.id);
  }

  @Get('finance/closings')
  @Roles(...FINANCE_READ_ROLES)
  @ApiOperation({ summary: 'Historique des clôtures (jours précédents)' })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listClosings(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('limit') limit?: string,
  ) {
    return this.finance.listClosings({
      dateFrom,
      dateTo,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('finance/closings/:idOrDate')
  @Roles(...FINANCE_READ_ROLES)
  getClosing(@Param('idOrDate') idOrDate: string) {
    return this.finance.getClosing(idOrDate);
  }
}
