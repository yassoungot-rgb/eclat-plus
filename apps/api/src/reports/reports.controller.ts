import {
  Controller,
  Get,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { REPORTS_READ_ROLES } from '../common/roles';
import { ReportsExportService } from './reports-export.service';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exports: ReportsExportService,
  ) {}

  @Get('meta')
  @Roles(...REPORTS_READ_ROLES)
  @ApiOperation({ summary: 'Catalogue des rapports et périodes disponibles' })
  meta() {
    return this.reports.listKinds();
  }

  @Get()
  @Roles(...REPORTS_READ_ROLES)
  @ApiOperation({
    summary:
      'Rapport JSON réel (données DB) — bilans, ventes, stocks, livraisons…',
  })
  @ApiQuery({ name: 'type', required: true, example: 'bilan' })
  @ApiQuery({
    name: 'period',
    required: false,
    example: 'month',
    description: 'day | week | month | year | custom',
  })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'anchor', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getReport(
    @Query('type') type: string,
    @Query('period') period?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('anchor') anchor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reports.getReport({
      type,
      period,
      dateFrom,
      dateTo,
      anchor,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('export')
  @Roles(...REPORTS_READ_ROLES)
  @ApiOperation({
    summary: 'Export téléchargeable PDF (pdfkit) ou Excel (exceljs)',
  })
  @ApiProduces(
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiQuery({ name: 'type', required: true })
  @ApiQuery({ name: 'format', required: true, example: 'pdf' })
  @ApiQuery({ name: 'period', required: false })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'anchor', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async export(
    @Res({ passthrough: true }) res: Response,
    @Query('type') type: string,
    @Query('format') format: string,
    @Query('period') period?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('anchor') anchor?: string,
    @Query('limit') limit?: string,
  ) {
    const report = await this.reports.getReport({
      type,
      period,
      dateFrom,
      dateTo,
      anchor,
      limit: limit ? Number(limit) : undefined,
    });

    const fmt = (format || 'pdf').toLowerCase();
    if (fmt === 'xlsx' || fmt === 'excel' || fmt === 'xls') {
      const buf = await this.exports.toExcel(report);
      const filename = this.exports.filename(report, 'xlsx');
      res.set({
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': buf.length,
      });
      return new StreamableFile(buf);
    }

    const buf = await this.exports.toPdf(report);
    const filename = this.exports.filename(report, 'pdf');
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buf.length,
    });
    return new StreamableFile(buf);
  }
}
