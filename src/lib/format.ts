import { format, parseISO, startOfDay, endOfDay, isWithinInterval } from 'date-fns'
import { fr } from 'date-fns/locale'

export type FormatMoneyOptions = {
  /** Append " FCFA". Default true. Use false in data tables. */
  suffix?: boolean
}

export function formatMoney(amount: number, options?: FormatMoneyOptions) {
  const formatted = new Intl.NumberFormat('fr-FR', {
    style: 'decimal',
    maximumFractionDigits: 0,
  }).format(amount)
  return options?.suffix === false ? formatted : `${formatted} FCFA`
}

export function formatDate(iso: string) {
  return format(parseISO(iso), 'd MMM yyyy', { locale: fr })
}

export function formatDateTime(iso: string) {
  return format(parseISO(iso), "d MMM yyyy 'à' HH:mm", { locale: fr })
}

export function formatTime(iso: string) {
  return format(parseISO(iso), 'HH:mm', { locale: fr })
}

export function isSameDay(iso: string, day: Date = new Date()) {
  const d = parseISO(iso)
  return isWithinInterval(d, { start: startOfDay(day), end: endOfDay(day) })
}

export function todayLabel() {
  return format(new Date(), 'EEEE d MMMM yyyy', { locale: fr })
}
