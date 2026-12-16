import { describe, expect, it } from 'vitest';
import { allocateByAmount, validatePlan, type LineBalance } from '../domain/allocation.js';

const L = (id: string, month: number, type: 'RENT' | 'FEE', position: number, remaining: number): LineBalance => ({ lineId: id, installmentId: `i${month}`, periodStart: new Date(Date.UTC(2026, month, 1)), type, position, remaining });
const lines = [L('f2', 0, 'FEE', 2, 12_000), L('r1', 1, 'RENT', 0, 150_000), L('r0', 0, 'RENT', 0, 150_000), L('f1', 0, 'FEE', 1, 5_000)];

describe('répartition d’un paiement', () => {
  it('commence par l’échéance la plus ancienne, loyer avant frais', () => {
    const { plan, leftover } = allocateByAmount(lines, 160_000);
    expect(plan).toEqual([{ lineId: 'r0', amount: 150_000 }, { lineId: 'f1', amount: 5_000 }, { lineId: 'f2', amount: 5_000 }]);
    expect(leftover).toBe(0);
  });
  it('règle plusieurs échéances d’un coup (« payé jusqu’au… »)', () => {
    const { plan } = allocateByAmount(lines, 317_000);
    expect(plan.map((p) => p.lineId)).toEqual(['r0', 'f1', 'f2', 'r1']); expect(plan.reduce((s, p) => s + p.amount, 0)).toBe(317_000);
  });
  it('signale le reliquat quand le montant dépasse l’échéancier existant', () => { expect(allocateByAmount(lines, 400_000).leftover).toBe(400_000 - 317_000); });
  it('accepte un paiement partiel : le loyer seul ne rend jamais le loyer impayé à cause des frais', () => {
    expect(validatePlan([{ lineId: 'r0', amount: 150_000 }], lines)).toBe(150_000);
  });
  it('refuse les lignes inconnues, les doublons, les montants nuls et les dépassements', () => {
    expect(() => validatePlan([{ lineId: 'x', amount: 1 }], lines)).toThrow();
    expect(() => validatePlan([{ lineId: 'r0', amount: 1 }, { lineId: 'r0', amount: 1 }], lines)).toThrow();
    expect(() => validatePlan([{ lineId: 'r0', amount: 0 }], lines)).toThrow();
    expect(() => validatePlan([{ lineId: 'r0', amount: 150_001 }], lines)).toThrow();
    expect(() => validatePlan([], lines)).toThrow();
  });
});
