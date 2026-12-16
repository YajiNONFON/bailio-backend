import { addDays } from '../../../shared/dates.js';
import { planSchedule, type Term } from './schedule.js';

/**
 * Date d'effet d'un changement de loyer, jamais rétroactif :
 * - contrat à durée déterminée : le lendemain de la fin de période (renouvellement) ;
 * - contrat sans fin : début de la prochaine période (le mois commencé garde l'ancien loyer).
 */
export function rentChangeEffectiveOn(a: { leaseStart: Date; terms: Term[]; now: Date; endsOn: Date | null }): Date {
  if (a.endsOn) return addDays(a.endsOn, 1);
  const horizon = new Date(Date.UTC(a.now.getUTCFullYear() + 2, a.now.getUTCMonth(), 28));
  const next = planSchedule({ leaseStart: a.leaseStart, terms: a.terms, until: horizon }).find((p) => p.periodStart.getTime() > a.now.getTime());
  if (!next) throw new Error('Aucune période future');
  return next.periodStart;
}
