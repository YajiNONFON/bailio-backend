import { describe, expect, it } from 'vitest';
import { iso } from '../../../shared/dates.js';
import { dueDateFor, overduePeriods, paidUntil, planSchedule, type Term } from '../domain/schedule.js';
import { rentChangeEffectiveOn } from '../domain/rent.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const term = (o: Partial<Term> = {}): Term => ({ rent: 150_000, fees: [{ label: 'Eau', amount: 5_000 }, { label: 'Électricité', amount: 12_000 }], periodicity: 'MENSUELLE', dueDay: null, effectiveOn: d('2025-03-16'), endsOn: null, ...o });

describe('échéancier', () => {
  it('ancre les périodes sur la date d’entrée (entré le 16 → chaque 16)', () => {
    const s = planSchedule({ leaseStart: d('2025-03-16'), terms: [term()], until: d('2025-06-30') });
    expect(s.map((p) => iso(p.periodStart))).toEqual(['2025-03-16', '2025-04-16', '2025-05-16', '2025-06-16']);
    expect(s.map((p) => iso(p.dueOn))).toEqual(['2025-03-16', '2025-04-16', '2025-05-16', '2025-06-16']);
    expect(iso(s[0].periodEnd)).toBe('2025-04-15');
  });
  it('applique le jour d’échéance fixé quand il existe', () => {
    expect(iso(dueDateFor(d('2025-03-16'), 5))).toBe('2025-04-05');
    expect(iso(dueDateFor(d('2025-03-02'), 5))).toBe('2025-03-05');
    expect(iso(dueDateFor(d('2025-03-02'), null))).toBe('2025-03-02');
  });
  it('ne dérive pas sur les fins de mois (31 janvier → 28 février → 31 mars)', () => {
    const s = planSchedule({ leaseStart: d('2026-01-31'), terms: [term({ effectiveOn: d('2026-01-31') })], until: d('2026-03-31') });
    expect(s.map((p) => iso(p.periodStart))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });
  it('garde le loyer et chaque frais sur des lignes séparées', () => {
    const [p] = planSchedule({ leaseStart: d('2025-03-16'), terms: [term()], until: d('2025-03-16') });
    expect(p.lines).toEqual([{ type: 'RENT', label: 'Loyer', amount: 150_000, position: 0 }, { type: 'FEE', label: 'Eau', amount: 5_000, position: 1 }, { type: 'FEE', label: 'Électricité', amount: 12_000, position: 2 }]);
  });
  it('multiplie loyer et frais par la durée d’une période trimestrielle ou annuelle', () => {
    const q = planSchedule({ leaseStart: d('2026-01-01'), terms: [term({ periodicity: 'TRIMESTRIELLE', effectiveOn: d('2026-01-01') })], until: d('2026-04-01') });
    expect(q).toHaveLength(2); expect(q[0].lines[0].amount).toBe(450_000); expect(q[0].lines[1].amount).toBe(15_000); expect(iso(q[1].periodStart)).toBe('2026-04-01');
    const y = planSchedule({ leaseStart: d('2026-01-01'), terms: [term({ periodicity: 'ANNUELLE', effectiveOn: d('2026-01-01') })], until: d('2027-06-01') });
    expect(y.map((p) => p.lines[0].amount)).toEqual([1_800_000, 1_800_000]); expect(iso(y[0].periodEnd)).toBe('2026-12-31');
  });
  it('un changement de loyer ne touche que les périodes qui commencent après sa date d’effet', () => {
    const terms = [term(), term({ rent: 160_000, effectiveOn: d('2025-05-16') })];
    const s = planSchedule({ leaseStart: d('2025-03-16'), terms, until: d('2025-06-30') });
    expect(s.map((p) => p.lines[0].amount)).toEqual([150_000, 150_000, 160_000, 160_000]);
  });
  it('s’arrête à la fin d’un contrat à durée déterminée, puis reprend après un renouvellement', () => {
    const a = term({ endsOn: d('2025-05-15') });
    expect(planSchedule({ leaseStart: d('2025-03-16'), terms: [a], until: d('2026-01-01') })).toHaveLength(2);
    const b = term({ effectiveOn: d('2025-05-16'), endsOn: d('2025-07-15') });
    expect(planSchedule({ leaseStart: d('2025-03-16'), terms: [a, b], until: d('2026-01-01') })).toHaveLength(4);
  });
});
describe('états dérivés', () => {
  const i = (e: string, remaining: number, due = e, cancelled = false) => ({ periodEnd: d(e), dueOn: d(due), remaining, cancelled });
  it('« payé jusqu’au » s’arrête au premier trou', () => {
    expect(iso(paidUntil([i('2025-04-15', 0), i('2025-05-15', 0), i('2025-06-15', 10), i('2025-07-15', 0)], d('2025-03-16')))).toBe('2025-05-15');
    expect(iso(paidUntil([i('2025-04-15', 10)], d('2025-03-16')))).toBe('2025-03-15');
  });
  it('compte les périodes en retard après la tolérance, sans compter les périodes annulées', () => {
    const list = [i('2025-04-15', 5, '2025-03-16'), i('2025-05-15', 5, '2025-04-16'), i('2025-06-15', 5, '2025-05-16', true), i('2025-07-15', 0, '2025-06-16')];
    expect(overduePeriods(list, d('2025-04-20'), 5)).toBe(1);
    expect(overduePeriods(list, d('2025-06-30'), 5)).toBe(2);
  });
});
describe('date d’effet d’un changement de loyer', () => {
  it('contrat sans fin : début de la période suivante (le mois commencé garde l’ancien loyer)', () => {
    expect(iso(rentChangeEffectiveOn({ leaseStart: d('2025-03-16'), terms: [term()], now: d('2025-11-25'), endsOn: null }))).toBe('2025-12-16');
  });
  it('contrat à durée déterminée : lendemain de la fin', () => {
    expect(iso(rentChangeEffectiveOn({ leaseStart: d('2025-03-16'), terms: [term()], now: d('2025-11-25'), endsOn: d('2026-03-15') }))).toBe('2026-03-16');
  });
});
