import { addDays, addMonths, daysInMonth } from '../../../shared/dates.js';
import type { Periodicity } from '../../../generated/enums.js';

export const MONTHS_PER: Record<Periodicity, number> = { MENSUELLE: 1, TRIMESTRIELLE: 3, SEMESTRIELLE: 6, ANNUELLE: 12 };
export interface Fee { label: string; amount: number }
export interface Term { rent: number; fees: Fee[]; periodicity: Periodicity; dueDay: number | null; effectiveOn: Date; endsOn: Date | null }
export interface PlannedLine { type: 'RENT' | 'FEE'; label: string; amount: number; position: number }
export interface PlannedInstallment { periodStart: Date; periodEnd: Date; dueOn: Date; lines: PlannedLine[] }

/** Conditions applicables à une date : la dernière ligne de conditions entrée en vigueur. */
export function termAt(terms: Term[], d: Date): Term {
  const sorted = [...terms].sort((a, b) => a.effectiveOn.getTime() - b.effectiveOn.getTime());
  let t = sorted[0];
  for (const x of sorted) if (x.effectiveOn.getTime() <= d.getTime()) t = x;
  return t;
}
/** Échéance d'une période : le jour fixé (ex. le 5) s'il existe, sinon le jour d'entrée. Jamais avant le début de période. */
export function dueDateFor(periodStart: Date, dueDay: number | null): Date {
  if (!dueDay) return periodStart;
  const y = periodStart.getUTCFullYear(), m = periodStart.getUTCMonth();
  const c = new Date(Date.UTC(y, m, Math.min(dueDay, daysInMonth(y, m))));
  return c.getTime() >= periodStart.getTime() ? c : addMonths(new Date(Date.UTC(y, m, 1)), 1, Math.min(dueDay, 28));
}
/** Échéancier : périodes ancrées sur la date d'entrée, jusqu'à `until`. Loyer et chaque frais restent des lignes séparées. */
export function planSchedule(a: { leaseStart: Date; terms: Term[]; until: Date }): PlannedInstallment[] {
  const out: PlannedInstallment[] = [];
  const anchor = a.leaseStart.getUTCDate();
  let months = 0;
  for (let guard = 0; guard < 600; guard++) {
    const start = addMonths(a.leaseStart, months, anchor);
    if (start.getTime() > a.until.getTime()) break;
    const t = termAt(a.terms, start);
    if (t.endsOn && start.getTime() > t.endsOn.getTime()) break;
    const step = MONTHS_PER[t.periodicity];
    const lines: PlannedLine[] = [{ type: 'RENT' as const, label: 'Loyer', amount: t.rent * step, position: 0 }, ...t.fees.map((f, i) => ({ type: 'FEE' as const, label: f.label, amount: f.amount * step, position: i + 1 }))].filter((l) => l.amount > 0);
    out.push({ periodStart: start, periodEnd: addDays(addMonths(a.leaseStart, months + step, anchor), -1), dueOn: dueDateFor(start, t.dueDay), lines });
    months += step;
  }
  return out;
}
export interface InstLike { periodEnd: Date; cancelled: boolean; remaining: number }
/** « Payé jusqu'au » : fin de la dernière période réglée sans trou depuis l'entrée. */
export function paidUntil(insts: InstLike[], leaseStart: Date): Date {
  let last = addDays(leaseStart, -1);
  for (const i of insts) { if (i.cancelled) continue; if (i.remaining > 0) break; last = i.periodEnd; }
  return last;
}
export interface DueLike { dueOn: Date; cancelled: boolean; remaining: number }
export const overduePeriods = (insts: DueLike[], now: Date, toleranceDays: number) =>
  insts.filter((i) => !i.cancelled && i.remaining > 0 && addDays(i.dueOn, toleranceDays).getTime() < now.getTime()).length;
export const unpaidAsOf = (insts: DueLike[], asOf: Date) => insts.filter((i) => !i.cancelled && i.dueOn.getTime() <= asOf.getTime());
