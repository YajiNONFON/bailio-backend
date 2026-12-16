import { describe, expect, it } from 'vitest';
import { ledgerRows, toCsv } from '../domain/ledger-rows.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const pay = (id: string, on: string, receipt: string) => ({ id, paidOn: d(on), mode: 'CASH', receiptNumber: receipt });
describe('bilan par échéance', () => {
  const inst = (id: string, start: string, end: string, due: string, rentPaid: Array<[number, ReturnType<typeof pay>]>) => ({ id, periodStart: d(start), periodEnd: d(end), dueOn: d(due), cancelled: false, lines: [{ type: 'RENT' as const, amount: 150_000, allocations: rentPaid.map(([amount, payment]) => ({ amount, payment })) }, { type: 'FEE' as const, amount: 5_000, allocations: [] }] });
  it('distingue payé, partiel, impayé et à venir', () => {
    const rows = ledgerRows([inst('1', '2026-08-01', '2026-08-31', '2026-08-01', [[150_000, pay('p1', '2026-08-03', 'R-1')]]), inst('2', '2026-09-01', '2026-09-30', '2026-09-01', []), inst('3', '2026-12-01', '2026-12-31', '2026-12-01', [])], d('2026-11-25'));
    expect(rows.map((r) => r.status)).toEqual(['PARTIAL', 'LATE', 'UPCOMING']);
    expect(rows[0]).toMatchObject({ rent: 150_000, fees: 5_000, total: 155_000, paid: 150_000, remaining: 5_000, paidOn: '2026-08-03', receipt: 'R-1', period: 'Août 2026' });
  });
  it('ignore un paiement annulé (net nul) et garde la dernière date de règlement', () => {
    const row = ledgerRows([inst('1', '2026-08-01', '2026-08-31', '2026-08-01', [[150_000, pay('a', '2026-08-03', 'R-1')], [-150_000, pay('a', '2026-08-03', 'R-1')], [150_000, pay('b', '2026-08-20', 'R-2')]])], d('2026-11-25'))[0];
    expect(row.paid).toBe(150_000); expect(row.receipt).toBe('R-2'); expect(row.paidOn).toBe('2026-08-20');
  });
  it('neutralise l’injection de formules dans les exports Excel', () => {
    const csv = toCsv(['Nom'], [['=HYPERLINK("http://evil")'], ['+1'], ['normal']]);
    expect(csv).toContain(`"'=HYPERLINK`); expect(csv).toContain(`"'+1"`); expect(csv).toContain('"normal"');
  });
});
