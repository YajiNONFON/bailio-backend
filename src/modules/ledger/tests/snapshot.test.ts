import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../domain/snapshot.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const inst = (id: string, start: string, end: string, due: string) => ({ id, periodStart: d(start), periodEnd: d(end), dueOn: d(due), cancelled: false, lines: [{ id: `${id}r`, type: 'RENT' as const, label: 'Loyer', amount: 150_000, position: 0 }, { id: `${id}f`, type: 'FEE' as const, label: 'Eau', amount: 5_000, position: 1 }] });
describe('soldes recalculés', () => {
  const base = { installments: [inst('a', '2026-09-16', '2026-10-15', '2026-09-16'), inst('b', '2026-10-16', '2026-11-15', '2026-10-16'), inst('c', '2026-11-16', '2026-12-15', '2026-11-16')], leaseStart: d('2026-09-16'), now: d('2026-11-25'), toleranceDays: 5 };
  it('calcule payé, reste dû, impayés et « payé jusqu’au »', () => {
    const s = buildSnapshot({ ...base, sums: new Map([['ar', 150_000], ['af', 5_000], ['br', 150_000]]), entries: [{ type: 'ADVANCE_IN', amount: 450_000 }, { type: 'DEPOSIT_IN', amount: 150_000 }] });
    expect(s.installments.map((i) => i.status)).toEqual(['PAID', 'PARTIAL', 'UNPAID']);
    expect(s.unpaid).toBe(5_000 + 155_000);
    expect(s.paidUntil.toISOString().slice(0, 10)).toBe('2026-10-15');
    expect(s.overduePeriods).toBe(2);
    expect(s.advance).toEqual({ initial: 450_000, unpaid: 160_000, projected: 290_000, shortfall: 0 });
    expect(s.depositReceived).toBe(150_000);
  });
  it('un paiement annulé (affectation négative) rétablit exactement le reste dû', () => {
    const s = buildSnapshot({ ...base, sums: new Map([['ar', 150_000 - 150_000]]), entries: [] });
    expect(s.installments[0].remaining).toBe(155_000);
  });
  it('ignore les échéances annulées dans les impayés', () => {
    const s = buildSnapshot({ ...base, installments: base.installments.map((i) => (i.id === 'c' ? { ...i, cancelled: true } : i)), sums: new Map(), entries: [] });
    expect(s.unpaid).toBe(310_000);
  });
});
