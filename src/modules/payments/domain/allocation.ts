import { unprocessable } from '../../../shared/errors.js';

export interface LineBalance { lineId: string; installmentId: string; periodStart: Date; type: 'RENT' | 'FEE'; position: number; remaining: number }
export interface PlanLine { lineId: string; amount: number }
const order = (a: LineBalance, b: LineBalance) => a.periodStart.getTime() - b.periodStart.getTime() || (a.type === b.type ? a.position - b.position : a.type === 'RENT' ? -1 : 1);

/** Répartition automatique d'un montant : échéances les plus anciennes d'abord, loyer avant frais. */
export function allocateByAmount(lines: LineBalance[], amount: number): { plan: PlanLine[]; leftover: number } {
  let left = amount; const plan: PlanLine[] = [];
  for (const l of [...lines].filter((x) => x.remaining > 0).sort(order)) {
    if (left <= 0) break;
    const a = Math.min(left, l.remaining); plan.push({ lineId: l.lineId, amount: a }); left -= a;
  }
  return { plan, leftover: left };
}
/** Un plan explicite (lignes cochées) doit viser des lignes existantes, sans doublon, sans dépasser le reste dû. */
export function validatePlan(plan: PlanLine[], lines: LineBalance[]): number {
  const by = new Map(lines.map((l) => [l.lineId, l])); const seen = new Set<string>(); let total = 0;
  if (!plan.length) throw unprocessable('Aucune ligne à payer', 'EMPTY_PLAN');
  for (const p of plan) {
    const l = by.get(p.lineId);
    if (!l) throw unprocessable('Une ligne n’appartient pas à ce contrat', 'UNKNOWN_LINE');
    if (seen.has(p.lineId)) throw unprocessable('Ligne en double', 'DUPLICATE_LINE');
    seen.add(p.lineId);
    if (!Number.isInteger(p.amount) || p.amount <= 0) throw unprocessable('Montant invalide', 'INVALID_AMOUNT');
    if (p.amount > l.remaining) throw unprocessable('Le montant dépasse le reste dû sur une ligne', 'OVERPAYMENT');
    total += p.amount;
  }
  return total;
}
