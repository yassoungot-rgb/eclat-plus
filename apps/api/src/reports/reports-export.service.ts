import { Injectable } from '@nestjs/common';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import ExcelJS from 'exceljs';
import { formatFcfa } from '@eclat-plus/shared';
import { ReportsService } from './reports.service';

type ReportPayload = Awaited<ReturnType<ReportsService['getReport']>>;

@Injectable()
export class ReportsExportService {
  constructor(private readonly reports: ReportsService) {}

  async toPdf(report: ReportPayload): Promise<Buffer> {
    const totals = this.reports.extractTotals(report);
    const pdf = await PDFDocument.create();
    pdf.setTitle(`ECLAT-PLUS — ${report.label}`);
    pdf.setAuthor('ECLAT-PLUS');

    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

    let page = pdf.addPage([595, 842]); // A4
    let y = 800;
    const left = 48;
    const maxWidth = 500;
    const lineGap = 14;

    const ensureSpace = (need = 40) => {
      if (y < need) {
        page = pdf.addPage([595, 842]);
        y = 800;
      }
    };

    const draw = (
      text: string,
      opts?: { bold?: boolean; size?: number; color?: ReturnType<typeof rgb> },
    ) => {
      ensureSpace();
      const size = opts?.size ?? 10;
      const used = opts?.bold ? fontBold : font;
      const safe = sanitizePdfText(text);
      const lines = wrapText(safe, maxWidth, size, used);
      for (const line of lines) {
        ensureSpace();
        page.drawText(line, {
          x: left,
          y,
          size,
          font: used,
          color: opts?.color ?? rgb(0.17, 0.14, 0.13),
        });
        y -= lineGap;
      }
    };

    draw('ECLAT-PLUS', {
      bold: true,
      size: 18,
      color: rgb(0.17, 0.14, 0.13),
    });
    draw(report.label, {
      bold: true,
      size: 13,
      color: rgb(0.55, 0.27, 0.31),
    });
    y -= 4;
    draw(
      `Période : ${report.period.from} → ${report.period.to} (${report.period.preset})`,
      { size: 9, color: rgb(0.35, 0.35, 0.35) },
    );
    draw(
      `Généré le : ${new Date(report.generatedAt).toLocaleString('fr-FR')}`,
      { size: 9, color: rgb(0.35, 0.35, 0.35) },
    );
    draw(`Devise : ${report.currency} (FCFA entiers)`, {
      size: 9,
      color: rgb(0.35, 0.35, 0.35),
    });

    y -= 8;
    draw('Totaux', { bold: true, size: 12 });
    y -= 2;
    if (totals.length === 0) {
      draw('(aucun total numérique)', { size: 9 });
    } else {
      for (const t of totals) {
        draw(`${t.key} : ${formatFcfa(t.value)}`, { size: 10 });
      }
    }

    const data = report.data as {
      rows?: Array<Record<string, unknown>>;
      note?: string;
      daily?: Array<Record<string, unknown>>;
    };

    if (data.note) {
      y -= 6;
      draw(data.note, { size: 8, color: rgb(0.4, 0.4, 0.4) });
    }

    const tableRows = data.rows?.slice(0, 35) || data.daily?.slice(0, 35);
    if (tableRows && tableRows.length > 0) {
      y -= 8;
      draw('Détail (aperçu)', { bold: true, size: 12 });
      y -= 2;
      const keys = Object.keys(tableRows[0]).slice(0, 5);
      for (const row of tableRows) {
        const line = keys
          .map((k) => {
            const v = row[k];
            if (v == null) return `${k}:—`;
            if (typeof v === 'number') return `${k}:${v}`;
            if (typeof v === 'object') return `${k}:…`;
            return `${k}:${String(v).slice(0, 32)}`;
          })
          .join(' | ');
        draw(line, { size: 7, color: rgb(0.2, 0.2, 0.2) });
      }
      if ((data.rows?.length || data.daily?.length || 0) > 35) {
        draw('… lignes supplémentaires dans l’export Excel', {
          size: 8,
          color: rgb(0.5, 0.5, 0.5),
        });
      }
    }

    y -= 12;
    draw(
      'Ventes = CA payé/livré · Encaissements = SALE_RECEIPT · Reversements ≠ nouvelle vente',
      { size: 7, color: rgb(0.55, 0.55, 0.55) },
    );

    const bytes = await pdf.save();
    return Buffer.from(bytes);
  }

  async toExcel(report: ReportPayload): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'ECLAT-PLUS';
    workbook.created = new Date();

    const summary = workbook.addWorksheet('Résumé');
    summary.columns = [
      { header: 'Champ', key: 'field', width: 28 },
      { header: 'Valeur', key: 'value', width: 40 },
    ];
    summary.addRow({ field: 'Rapport', value: report.label });
    summary.addRow({ field: 'Type', value: report.type });
    summary.addRow({
      field: 'Période',
      value: `${report.period.from} → ${report.period.to}`,
    });
    summary.addRow({ field: 'Preset', value: report.period.preset });
    summary.addRow({ field: 'Généré', value: report.generatedAt });
    summary.addRow({ field: 'Devise', value: report.currency });
    summary.addRow({});

    const totals = this.reports.extractTotals(report);
    summary.addRow({ field: '— TOTAUX —', value: '' });
    for (const t of totals) {
      summary.addRow({ field: t.key, value: t.value });
    }

    const data = report.data as {
      rows?: Array<Record<string, unknown>>;
      daily?: Array<Record<string, unknown>>;
      byMethod?: Record<string, number>;
      byCategory?: Record<string, number>;
      bySource?: Record<string, number>;
      byStatus?: Record<string, number>;
      note?: string;
    };

    if (data.note) {
      summary.addRow({});
      summary.addRow({ field: 'Note', value: data.note });
    }

    const detailRows = data.rows || data.daily;
    if (detailRows && detailRows.length > 0) {
      const detail = workbook.addWorksheet('Détail');
      const keys = Object.keys(detailRows[0]);
      detail.columns = keys.map((k) => ({
        header: k,
        key: k,
        width: Math.min(28, Math.max(12, k.length + 2)),
      }));
      for (const row of detailRows) {
        const normalized: Record<string, string | number | boolean | null> = {};
        for (const k of keys) {
          const v = row[k];
          if (v == null) normalized[k] = null;
          else if (
            typeof v === 'string' ||
            typeof v === 'number' ||
            typeof v === 'boolean'
          ) {
            normalized[k] = v;
          } else if (v instanceof Date) {
            normalized[k] = v.toISOString();
          } else {
            normalized[k] = JSON.stringify(v);
          }
        }
        detail.addRow(normalized);
      }
    }

    const maps: Array<[string, Record<string, number> | undefined]> = [
      ['Par moyen', data.byMethod],
      ['Par catégorie', data.byCategory],
      ['Par source', data.bySource],
      ['Par statut', data.byStatus],
    ];
    for (const [title, map] of maps) {
      if (!map || Object.keys(map).length === 0) continue;
      const ws = workbook.addWorksheet(title.slice(0, 31));
      ws.columns = [
        { header: 'Clé', key: 'key', width: 24 },
        { header: 'Montant / N', key: 'value', width: 16 },
      ];
      for (const [key, value] of Object.entries(map)) {
        ws.addRow({ key, value });
      }
    }

    const buf = await workbook.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  filename(report: ReportPayload, ext: 'pdf' | 'xlsx'): string {
    return `eclat-plus-${report.type}-${report.period.from}_${report.period.to}.${ext}`;
  }
}

/** Helvetica/WinAnsi : pas d’unicode exotique. */
function sanitizePdfText(text: string): string {
  return text
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≠/g, '!=')
    .replace(/–|—/g, '-')
    .replace(/’/g, "'")
    .replace(/[^\x00-\x7F]/g, '?');
}

function wrapText(
  text: string,
  maxWidth: number,
  size: number,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}
