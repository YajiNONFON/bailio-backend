import type { Actor, Ctx } from '../../shared/context.js';
import { addDays, monthKey, startOfMonth } from '../../shared/dates.js';
import { leaseScope, propertyScope } from '../../shared/policy.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { DashboardsRepository } from './dashboards.repository.js';
import type { ManagerDashboard, TenantDashboard } from './dashboards.types.js';

export class DashboardsService {
  private repo: DashboardsRepository; private ledger: LedgerService; private reports: ReportsService;
  constructor(private ctx: Ctx) { this.repo = new DashboardsRepository(ctx.db); this.ledger = new LedgerService(ctx); this.reports = new ReportsService(ctx); }

  /** Tableau de bord propriétaire / agence : tout est calculé sur le périmètre de l'acteur. */
  async manager(a: Actor): Promise<ManagerDashboard> {
    const now = this.ctx.now(), som = startOfMonth(now), eom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
    const [leases, props] = await Promise.all([this.repo.leases(leaseScope(a)), this.repo.properties(propertyScope(a))]);
    const ids = leases.map((l) => l.id);
    const snaps = new Map(await Promise.all(ids.map(async (id) => [id, await this.ledger.snapshot(id)] as const)));
    const month = await this.reports.periodTotals(ids, som, eom);
    const collected = month.rentCollected + month.feesCollected;
    const late = leases.filter((l) => (snaps.get(l.id)?.overduePeriods ?? 0) > 0);
    const lateIds = new Set(late.map((l) => l.id));
    const monthInst = await this.repo.upcomingInstallments(ids, som, eom);
    const paidThisMonth = monthInst.filter((i) => i.lines.every((ln) => ln.allocations.reduce((s, x) => s + x.amount, 0) >= ln.amount)).length;
    const units = props.flatMap((p) => p.units), occupied = units.filter((u) => u.status === 'OCCUPEE' || u.status === 'DEPART_EN_COURS').length;
    const from12 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const [pay, exp] = await Promise.all([this.repo.payments(ids, from12), a.role === 'OWNER' ? this.repo.expenses(null, from12) : Promise.resolve([])]);
    const cashflow = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1)), k = monthKey(d); return { month: k, income: pay.filter((p) => monthKey(p.occurredOn) === k).reduce((s, p) => s + p.amount, 0), expenses: exp.filter((e) => monthKey(e.spentOn) === k).reduce((s, e) => s + e.amount, 0) }; });
    const soon = await this.repo.upcomingInstallments(ids, day0(now), addDays(day0(now), 7));
    const lateTenants = late.map((l) => { const s = snaps.get(l.id)!; return { leaseId: l.id, tenantId: l.tenantId, name: l.tenant.name, unit: `${l.unit.property.name} · ${l.unit.number}`, property: l.unit.property.name, amount: s.unpaid, periodsLate: s.overduePeriods, phone: l.tenant.phone }; }).sort((x, y) => y.amount - x.amount);
    const declared = await this.repo.declared(ids);
    const byLease = new Map(leases.map((l) => [l.id, l]));
    const upcoming: ManagerDashboard['upcoming'] = [
      ...lateTenants.slice(0, 4).map((t) => ({ leaseId: t.leaseId, title: `${t.name} · ${t.unit}`, detail: `${t.periodsLate} échéance(s) impayée(s)`, status: 'LATE' as const, dueOn: now })),
      ...declared.map((p) => ({ leaseId: p.leaseId, title: `${p.lease.tenant.name} · ${p.lease.unit.property.name} ${p.lease.unit.number}`, detail: 'Paiement déclaré, à confirmer', status: 'DECLARED' as const, dueOn: p.createdAt })),
      ...soon.filter((i) => !lateIds.has(i.leaseId) && i.lines.some((ln) => ln.allocations.reduce((s, x) => s + x.amount, 0) < ln.amount)).slice(0, 6).map((i) => { const l = byLease.get(i.leaseId)!; return { leaseId: i.leaseId, title: `${l.tenant.name} · ${l.unit.property.name} ${l.unit.number}`, detail: `Échéance le ${i.dueOn.toISOString().slice(0, 10)}`, status: 'DUE' as const, dueOn: i.dueOn }; }),
    ];
    const expiring = leases.filter((l) => l.endsOn && l.endsOn.getTime() <= addDays(now, 30).getTime()).length;
    const props2 = props.map((p) => { const occ = p.units.filter((u) => u.status === 'OCCUPEE' || u.status === 'DEPART_EN_COURS'); return { id: p.id, name: p.name, city: p.city, kind: p.kind, photoUrl: p.photoUrl, units: p.units.length, occupied: occ.length, expectedMonthly: occ.reduce((s, u) => s + u.rent, 0), late: late.filter((l) => l.unit.propertyId === p.id).length }; });
    const unpaidAbs = Math.max(month.unpaid, 0), base = collected + unpaidAbs || 1;
    const [adv, dep] = await Promise.all([this.repo.entries(ids, 'ADVANCE_IN'), this.repo.entries(ids, 'DEPOSIT_IN')]);
    return {
      kpis: { activeTenants: new Set(leases.map((l) => l.tenantId)).size, paidThisMonth, collectedThisMonth: collected, expectedThisMonth: month.expected, recoveryRate: month.expected ? Math.round((collected / month.expected) * 100) : 0, occupancyRate: units.length ? Math.round((occupied / units.length) * 100) : 0, overdueTenants: late.length },
      cashflow, composition: { rent: Math.round((month.rentCollected / base) * 100), fees: Math.round((month.feesCollected / base) * 100), unpaid: Math.round((unpaidAbs / base) * 100) },
      properties: props2, featuredPropertyId: [...props2].sort((x, y) => y.late - x.late || y.units - x.units)[0]?.id ?? null,
      reminders: [{ id: 'relances', title: 'Relances', detail: `${late.length} locataire(s) en retard`, count: late.length }, { id: 'echeances', title: 'Échéances', detail: `${soon.length} échéance(s) dans 7 jours`, count: soon.length }, { id: 'contrats', title: 'Contrats', detail: `${expiring} contrat(s) à terme sous 30 jours`, count: expiring }],
      lateTenants, upcoming, outsideRevenue: { advancesReceived: adv.reduce((s, e) => s + e.amount, 0), depositsReceived: dep.reduce((s, e) => s + e.amount, 0) },
    };
  }

  async tenant(a: Actor): Promise<TenantDashboard> {
    const leases = await this.repo.leases({ tenantId: a.id });
    const out: TenantDashboard['leases'] = [];
    for (const l of leases) {
      const s = await this.ledger.snapshot(l.id);
      const next = s.installments.find((i) => !i.cancelled && i.remaining > 0);
      out.push({ leaseId: l.id, property: l.unit.property.name, unit: l.unit.number, status: l.status, paidUntil: s.paidUntil, overduePeriods: s.overduePeriods, nextDue: next ? { dueOn: next.dueOn, lines: next.lines.filter((x) => x.remaining > 0).map((x) => ({ label: x.label, amount: x.remaining })), total: next.remaining } : null, advance: s.advance });
    }
    const recent = await this.repo.tenantPayments(a.id);
    return { leases: out, recentPayments: recent.map((p) => ({ id: p.id, amount: p.amount, paidOn: p.paidOn, status: p.status, receiptNumber: p.receiptNumber, unit: `${p.lease.unit.property.name} · ${p.lease.unit.number}` })) };
  }
}
const day0 = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
