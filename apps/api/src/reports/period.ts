import { BadRequestException } from '@nestjs/common';
import {
  businessDateKey,
  toBusinessDate,
} from '../finance/day-lock';

export type PeriodPreset = 'day' | 'week' | 'month' | 'year' | 'custom';

export type ResolvedPeriod = {
  preset: PeriodPreset;
  from: Date;
  to: Date;
  fromKey: string;
  toKey: string;
  fromStart: Date;
  toEnd: Date;
};

function endOfDay(d: Date): Date {
  const e = new Date(d);
  e.setUTCHours(23, 59, 59, 999);
  return e;
}

/** Lundi UTC de la semaine contenant `day`. */
function startOfWeekUtc(day: Date): Date {
  const d = toBusinessDate(day);
  const dow = d.getUTCDay(); // 0=dim
  const offset = dow === 0 ? 6 : dow - 1;
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - offset),
  );
}

function endOfWeekUtc(day: Date): Date {
  const start = startOfWeekUtc(day);
  return new Date(
    Date.UTC(
      start.getUTCFullYear(),
      start.getUTCMonth(),
      start.getUTCDate() + 6,
    ),
  );
}

function startOfMonthUtc(day: Date): Date {
  const d = toBusinessDate(day);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function endOfMonthUtc(day: Date): Date {
  const d = toBusinessDate(day);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
}

function startOfYearUtc(day: Date): Date {
  const d = toBusinessDate(day);
  return new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
}

function endOfYearUtc(day: Date): Date {
  const d = toBusinessDate(day);
  return new Date(Date.UTC(d.getUTCFullYear(), 11, 31));
}

/**
 * Résout une période de rapport.
 * - day/week/month/year : ancré sur `anchor` (défaut = aujourd’hui) ou dateFrom
 * - custom : dateFrom + dateTo requis (sinon défaut 14 jours)
 */
export function resolvePeriod(params?: {
  period?: string;
  dateFrom?: string;
  dateTo?: string;
  anchor?: string;
}): ResolvedPeriod {
  const raw = (params?.period || 'month').toLowerCase();
  const preset = (
    ['day', 'week', 'month', 'year', 'custom'].includes(raw)
      ? raw
      : 'custom'
  ) as PeriodPreset;

  const anchor = toBusinessDate(
    params?.anchor || params?.dateFrom || undefined,
  );

  let from: Date;
  let to: Date;

  switch (preset) {
    case 'day':
      from = toBusinessDate(params?.dateFrom || anchor);
      to = toBusinessDate(params?.dateTo || from);
      if (from.getTime() !== to.getTime() && params?.dateTo) {
        // plage custom explicite sur preset day → autoriser multi-jours
        from = toBusinessDate(params.dateFrom || from);
        to = toBusinessDate(params.dateTo);
      } else {
        to = from;
      }
      break;
    case 'week':
      from = startOfWeekUtc(anchor);
      to = endOfWeekUtc(anchor);
      if (params?.dateFrom) from = toBusinessDate(params.dateFrom);
      if (params?.dateTo) to = toBusinessDate(params.dateTo);
      break;
    case 'month':
      from = startOfMonthUtc(anchor);
      to = endOfMonthUtc(anchor);
      if (params?.dateFrom) from = toBusinessDate(params.dateFrom);
      if (params?.dateTo) to = toBusinessDate(params.dateTo);
      break;
    case 'year':
      from = startOfYearUtc(anchor);
      to = endOfYearUtc(anchor);
      if (params?.dateFrom) from = toBusinessDate(params.dateFrom);
      if (params?.dateTo) to = toBusinessDate(params.dateTo);
      break;
    case 'custom':
    default:
      to = toBusinessDate(params?.dateTo || undefined);
      from = params?.dateFrom
        ? toBusinessDate(params.dateFrom)
        : new Date(
            Date.UTC(
              to.getUTCFullYear(),
              to.getUTCMonth(),
              to.getUTCDate() - 13,
            ),
          );
      break;
  }

  if (from.getTime() > to.getTime()) {
    throw new BadRequestException('dateFrom doit être ≤ dateTo');
  }

  // Garde-fou : max ~2 ans
  const maxMs = 800 * 24 * 60 * 60 * 1000;
  if (to.getTime() - from.getTime() > maxMs) {
    throw new BadRequestException('Période trop longue (max ~2 ans)');
  }

  return {
    preset,
    from,
    to,
    fromKey: businessDateKey(from),
    toKey: businessDateKey(to),
    fromStart: new Date(from),
    toEnd: endOfDay(to),
  };
}

export function iterateBusinessDays(from: Date, to: Date): Date[] {
  const days: Date[] = [];
  for (
    let t = toBusinessDate(from).getTime();
    t <= toBusinessDate(to).getTime();
    t += 24 * 60 * 60 * 1000
  ) {
    days.push(new Date(t));
  }
  return days;
}
