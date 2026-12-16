import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import { forbidden, notFound } from '../../shared/errors.js';
import { assertManager, assertProperty, leaseScope, propertyScope } from '../../shared/policy.js';
import { ledgerRows, toCsv, totals, type LedgerRow } from './domain/ledger-rows.js';
import { ReportsRepository } from './reports.repository.js';
import type { PeriodTotals, SummaryRow } from './reports.types.js';
import type { PropertyMonthlyQuery, SummaryQuery, TenantLedgerQuery } from './reports.dto.js';

/**
 * Base de calcul : les montants sont rattachés à la date d'ÉCHÉANCE des périodes. Les avances et cautions
 * sont toujours présentées à part et ne sont jamais comptées comme des revenus locatifs.
 */
export class ReportsService {
  private repo: ReportsRepository;
  constructor(private ctx: Ctx) { this.repo = new ReportsRepository(ctx.db); }

  async tenantLedger(a: Actor, q: z.infer<typeof TenantLedgerQuery>) {
    if (a.role === 'TENANT' && q.tenantId !== a.id) throw notFound();
    const leases = await this.repo.leases({ ...leaseScope(a), tenantId: q.tenantId, ...(q.leaseId ? { id: q.leaseId } : {}) });
    if (!leases.length) throw notFound();
    const insts = await this.repo.installments(leases.map((l) => l.id)), now = this.ctx.now();
    const out = leases.map((l) => { const rows = ledgerRows(insts.filter((i) => i.leaseId === l.id), now); return { leaseId: l.id, tenant: l.tenant, unit: `${l.unit.property.name} · ${l.unit.number}`, startedOn: l.startedOn, rows, totals: totals(rows) }; });
    return out;
  }
  tenantLedgerCsv(data: Awaited<ReturnType<ReportsService['tenantLedger']>>) {
    return toCsv(['Locataire', 'Logement', 'Période', 'Échéance', 'Loyer', 'Frais', 'Total', 'Payé', 'Reste', 'Statut', 'Réglé le', 'Mode', 'Reçu'], data.flatMap((l) => l.rows.map((r) => [l.tenant.name, l.unit, r.period, r.due, r.rent, r.fees, r.total, r.paid, r.remaining, r.status, r.paidOn, r.mode, r.receipt])));
  }

  /** Bilan d'une maison : chaque mois, chaque locataire (attendu, payé, reste dû). */
  async propertyMonthly(a: Actor, q: z.infer<typeof PropertyMonthlyQuery>) {
    assertManager(a); assertProperty(a, q.propertyId);
    const leases = await this.repo.leases({ unit: { propertyId: q.propertyId } });
    const insts = await this.repo.installments(leases.map((l) => l.id), q.from, q.to), now = this.ctx.now();
    const rows: (LedgerRow & { tenant: string; unit: string })[] = leases.flatMap((l) => ledgerRows(insts.filter((i) => i.leaseId === l.id), now).map((r) => ({ ...r, tenant: l.tenant.name, unit: l.unit.number })));
    const months = [...new Set(rows.map((r) => r.monthKey))].sort().reverse();
    return months.map((m) => { const rs = rows.filter((r) => r.monthKey === m); return { month: m, rows: rs, totals: totals(rs) }; });
  }
  propertyMonthlyCsv(data: Awaited<ReturnType<ReportsService['propertyMonthly']>>) {
    return toCsv(['Mois', 'Locataire', 'Unité', 'Total', 'Payé', 'Reste', 'Statut', 'Réglé le', 'Reçu'], data.flatMap((m) => m.rows.map((r) => [m.month, r.tenant, r.unit, r.total, r.paid, r.remaining, r.status, r.paidOn, r.receipt])));
  }

  /** Totaux d'une période pour un ensemble de contrats (utilisé aussi par les tableaux de bord). */
  async periodTotals(leaseIds: string[], from: Date, to: Date): Promise<PeriodTotals> {
    const insts = await this.repo.installments(leaseIds, from, to), now = this.ctx.now();
    let expected = 0, rentCollected = 0, feesCollected = 0, unpaid = 0;
    for (const i of insts) {
      if (i.cancelled) continue; let paid = 0, total = 0;
      for (const l of i.lines) { const p = l.allocations.reduce((s, x) => s + x.amount, 0); total += l.amount; paid += p; if (l.type === 'RENT') rentCollected += p; else feesCollected += p; }
      expected += total; if (i.dueOn.getTime() < now.getTime()) unpaid += total - paid;
    }
    return { expected, rentCollected, feesCollected, unpaid };
  }
  async summary(a: Actor, q: z.infer<typeof SummaryQuery>) {
    assertManager(a); if (q.propertyId) assertProperty(a, q.propertyId);
    const props = await this.repo.properties({ ...propertyScope(a), ...(q.propertyId ? { id: q.propertyId } : {}) });
    const rows: SummaryRow[] = [];
    let advances = 0, deposits = 0, advanceApplied = 0;
    for (const p of props) {
      const leases = await this.repo.leases({ unit: { propertyId: p.id } }), ids = leases.map((l) => l.id);
      const t = await this.periodTotals(ids, q.from, q.to);
      const expenses = a.role === 'OWNER' ? (await this.repo.expenses([p.id], q.from, q.to)).reduce((s, e) => s + e.amount, 0) : null;
      rows.push({ propertyId: p.id, propertyName: p.name, ...t, expenses, result: expenses === null ? null : t.rentCollected + t.feesCollected - expenses });
      const en = await this.repo.entries(ids, ['ADVANCE_IN', 'DEPOSIT_IN'], q.from, q.to);
      advances += en.filter((e) => e.type === 'ADVANCE_IN').reduce((s, e) => s + e.amount, 0); deposits += en.filter((e) => e.type === 'DEPOSIT_IN').reduce((s, e) => s + e.amount, 0);
      advanceApplied += (await this.repo.settlements(ids, q.from, q.to)).reduce((s, x) => s + x.advanceApplied, 0);
    }
    const sum = (k: 'expected' | 'rentCollected' | 'feesCollected' | 'unpaid') => rows.reduce((s, r) => s + r[k], 0);
    return { from: q.from, to: q.to, rows, totals: { expected: sum('expected'), rentCollected: sum('rentCollected'), feesCollected: sum('feesCollected'), unpaid: sum('unpaid'), expenses: a.role === 'OWNER' ? rows.reduce((s, r) => s + (r.expenses ?? 0), 0) : null, result: a.role === 'OWNER' ? rows.reduce((s, r) => s + (r.result ?? 0), 0) : null }, outsideRevenue: { advancesReceived: advances, depositsReceived: deposits, advanceAppliedAtExit: advanceApplied } };
  }
  summaryCsv(d: Awaited<ReturnType<ReportsService['summary']>>) {
    return toCsv(['Maison', 'Attendu', 'Loyers encaissés', 'Frais encaissés', 'Impayés', 'Dépenses', 'Résultat'], [...d.rows.map((r) => [r.propertyName, r.expected, r.rentCollected, r.feesCollected, r.unpaid, r.expenses, r.result]), ['Hors revenus : avances reçues', d.outsideRevenue.advancesReceived], ['Hors revenus : cautions reçues', d.outsideRevenue.depositsReceived]]);
  }
  forbidTenant(a: Actor) { if (a.role === 'TENANT') throw forbidden(); }
}
