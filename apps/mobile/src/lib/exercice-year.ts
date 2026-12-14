/** Mirrors gest dashboard Année d'exercice (2024–2035). */

export const EXERCISE_YEAR_MIN = 2024;
export const EXERCISE_YEAR_MAX = 2035;

export const EXERCISE_YEARS = Array.from(
  { length: EXERCISE_YEAR_MAX - EXERCISE_YEAR_MIN + 1 },
  (_, i) => EXERCISE_YEAR_MIN + i,
);

export function todayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function defaultExerciseYear(now = new Date()): number {
  const y = now.getFullYear();
  return Math.min(EXERCISE_YEAR_MAX, Math.max(EXERCISE_YEAR_MIN, y));
}

export function yearBounds(year: number): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

export function clampYmdToYear(ymd: string, year: number): string {
  const { from, to } = yearBounds(year);
  if (ymd < from) return from;
  if (ymd > to) return to;
  return ymd;
}

export function normalizeRange(from: string, to: string): { from: string; to: string } {
  return from <= to ? { from, to } : { from: to, to: from };
}

/** On year change: full calendar year, except current year → today. */
export function rangeForExerciseYear(
  year: number,
  now = new Date(),
): { from: string; to: string } {
  if (year === now.getFullYear()) {
    const day = todayKey(now);
    return { from: day, to: day };
  }
  return yearBounds(year);
}

/** Presets anchored in the selected exercise year. */
export function periodPreset(
  kind: 'day' | 'week' | 'month' | 'quarter' | 'year',
  year: number,
  now = new Date(),
): { from: string; to: string } {
  const isCurrentYear = year === now.getFullYear();
  const to = isCurrentYear ? new Date(now) : new Date(year, 11, 31);
  const from = new Date(to);
  if (kind === 'day') {
    /* same day */
  } else if (kind === 'week') {
    from.setDate(to.getDate() - 6);
  } else if (kind === 'month') {
    from.setFullYear(year, to.getMonth(), 1);
  } else if (kind === 'quarter') {
    const q = Math.floor(to.getMonth() / 3) * 3;
    from.setFullYear(year, q, 1);
  } else {
    from.setFullYear(year, 0, 1);
  }
  const toYmd = clampYmdToYear(to.toISOString().slice(0, 10), year);
  const fromYmd = clampYmdToYear(from.toISOString().slice(0, 10), year);
  return normalizeRange(fromYmd, toYmd);
}

export function isInDateRange(
  iso: string | null | undefined,
  from: string,
  to: string,
): boolean {
  if (!iso) return false;
  const day = String(iso).slice(0, 10);
  return day >= from && day <= to;
}
