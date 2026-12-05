import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ClosingStatus, type Prisma } from '@prisma/client';

export type DayLockClient = {
  dailyClosing: {
    findUnique: (args: {
      where: {
        registerId_businessDate: { registerId: string; businessDate: Date };
      };
    }) => Promise<{ status: ClosingStatus } | null>;
  };
};

/** Jour comptable à minuit local (Africa/Abidjan ≈ UTC+0 sans DST). */
export function toBusinessDate(input?: string | Date): Date {
  const d = input
    ? typeof input === 'string'
      ? new Date(input.includes('T') ? input : `${input}T12:00:00.000Z`)
      : new Date(input)
    : new Date();
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException('Date invalide');
  }
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

export function businessDateKey(d: Date): string {
  return toBusinessDate(d).toISOString().slice(0, 10);
}

/**
 * Refuse toute mutation financière si la journée est déjà CLOSED
 * (paiements, dépenses, caisse, reversements).
 */
export async function assertDayNotClosed(
  client: DayLockClient | Prisma.TransactionClient,
  registerId: string,
  businessDate: Date,
): Promise<void> {
  const day = toBusinessDate(businessDate);
  const closing = await client.dailyClosing.findUnique({
    where: {
      registerId_businessDate: { registerId, businessDate: day },
    },
  });
  if (closing?.status === ClosingStatus.CLOSED) {
    throw new ConflictException(
      `Journée ${businessDateKey(day)} déjà clôturée — modifications interdites`,
    );
  }
}
