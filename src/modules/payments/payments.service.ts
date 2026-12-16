import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import type { DbLike } from '../../shared/db.js';
import { Prisma } from '../../shared/db.js';
import { conflict, forbidden, notFound, unprocessable } from '../../shared/errors.js';
import { assertLeaseAccess, assertManager, leaseScope } from '../../shared/policy.js';
import { audit, notify } from '../../shared/audit.js';
import { LeasesService } from '../leases/leases.service.js';
import { PaymentsRepository } from './payments.repository.js';
import { allocateByAmount, validatePlan, type PlanLine } from './domain/allocation.js';
import type { PaymentView } from './payments.types.js';
import type { CreatePaymentDto, CreateReportDto, ListPaymentsQuery, ListReportsQuery } from './payments.dto.js';

type Req = Parameters<typeof audit>[1];
type Row = NonNullable<Awaited<ReturnType<PaymentsRepository['byId']>>>;

export class PaymentsService {
  private leases: LeasesService;
  constructor(private ctx: Ctx) { this.leases = new LeasesService(ctx); }
  private repo = (db: DbLike = this.ctx.db) => new PaymentsRepository(db);

  private async views(rows: Row[]): Promise<PaymentView[]> {
    const ids = [...new Set(rows.flatMap((p) => [p.declaredById, p.confirmedById].filter((x): x is string => !!x)))];
    const m = new Map((await this.repo().users(ids)).map((u) => [u.id, u]));
    return rows.map((p) => ({
      id: p.id, leaseId: p.leaseId, amount: p.amount, paidOn: p.paidOn, mode: p.mode, status: p.status, reference: p.reference, receiptNumber: p.receiptNumber, proofUrl: p.proofUrl,
      declaredBy: { id: p.declaredById, name: m.get(p.declaredById)?.name ?? '—', role: p.declaredByRole }, confirmedBy: p.confirmedById ? { id: p.confirmedById, name: m.get(p.confirmedById)?.name ?? '—', role: p.confirmedByRole! } : null,
      confirmedAt: p.confirmedAt, rejectedReason: p.rejectedReason, tenant: p.lease.tenant, unit: { id: p.lease.unit.id, label: `${p.lease.unit.property.name} · ${p.lease.unit.number}` }, property: p.lease.unit.property, createdAt: p.createdAt,
    }));
  }
  private async people(propertyId: string, tenantId: string) { const m = await this.repo().managers(propertyId); return { managers: [...m.owners, ...m.agencies], all: [...m.owners, ...m.agencies, tenantId] }; }
  private async load(a: Actor, id: string) { const p = await this.repo().byId(id); if (!p) throw notFound(); assertLeaseAccess(a, p.lease); return p; }

  async list(a: Actor, q: z.infer<typeof ListPaymentsQuery>) {
    const rows = await this.repo().list({ lease: { ...leaseScope(a), ...(q.propertyId ? { unit: { propertyId: q.propertyId } } : {}) }, ...(q.status ? { status: q.status } : {}), ...(q.leaseId ? { leaseId: q.leaseId } : {}) });
    return this.views(rows);
  }
  async get(a: Actor, id: string) { return (await this.views([await this.load(a, id)]))[0]; }

  /** Construit le plan de répartition : lignes cochées (validées) ou montant réparti sur les plus anciennes échéances. */
  private async buildPlan(leaseId: string, d: z.infer<typeof CreatePaymentDto>): Promise<{ plan: PlanLine[]; total: number }> {
    await this.leases.ensureInstallments(leaseId);
    let lines = await this.repo().outstanding(leaseId);
    if (d.lines) return { plan: d.lines, total: validatePlan(d.lines, lines) };
    let r = allocateByAmount(lines, d.amount!), extra = 0;
    while (r.leftover > 0 && extra < 24) { extra++; await this.leases.ensureInstallments(leaseId, extra); lines = await this.repo().outstanding(leaseId); r = allocateByAmount(lines, d.amount!); }
    if (r.leftover > 0) throw unprocessable('Le montant dépasse ce qui est dû sur la période couverte', 'AMOUNT_EXCEEDS_SCHEDULE');
    return { plan: r.plan, total: d.amount! };
  }

  async create(a: Actor, d: z.infer<typeof CreatePaymentDto>, idemHeader: string | undefined, req: Req) {
    const lease = await this.repo().lease(d.leaseId); if (!lease) throw notFound();
    assertLeaseAccess(a, lease);
    if (d.record && a.role === 'TENANT') throw forbidden('Un locataire ne peut que déclarer un paiement');
    if (lease.status === 'CLOSED') throw conflict('Contrat clôturé', 'INVALID_STATE');
    const key = idemHeader ? `${a.id}:${idemHeader}` : undefined;
    if (key) { const ex = await this.repo().byKey(key); if (ex) { if (ex.leaseId !== d.leaseId) throw conflict('Clé d’idempotence déjà utilisée', 'IDEMPOTENCY_CONFLICT'); return { payment: (await this.views([ex]))[0], replayed: true }; } }
    const { plan, total } = await this.buildPlan(d.leaseId, d);
    const base: Prisma.PaymentUncheckedCreateInput = { leaseId: d.leaseId, amount: total, paidOn: d.paidOn, mode: d.mode, reference: d.reference, proofUrl: d.proofUrl, declaredById: a.id, declaredByRole: a.role, plan: plan as unknown as Prisma.InputJsonValue, idempotencyKey: key };
    const created = await (d.record
      ? this.ctx.db.$transaction(async (tx) => { const p = await this.repo(tx).create(base); await this.confirmInTx(tx, a, p.id); return (await this.repo(tx).byId(p.id))!; })
      : this.repo().create(base)).catch((e) => { if ((e as { code?: string }).code === 'P2002') throw conflict('Paiement déjà enregistré (clé d’idempotence)', 'IDEMPOTENCY_CONFLICT'); throw e; });
    const ppl = await this.people(lease.unit.propertyId, lease.tenantId);
    await audit(this.ctx, req, { action: d.record ? 'payment_recorded' : 'payment_declared', entity: 'Payment', entityId: created.id, meta: { montant: total } });
    if (d.record) await notify(this.ctx, ppl.all, { type: 'payment', title: 'Paiement confirmé', body: `${total} FCFA encaissés (reçu ${created.receiptNumber}).`, link: `/paiements` });
    else await notify(this.ctx, ppl.managers.filter((x) => x !== a.id), { type: 'payment', title: 'Paiement déclaré', body: `${total} FCFA à confirmer.`, link: '/paiements' });
    return { payment: (await this.views([created]))[0], replayed: false };
  }

  /** Confirmation atomique : verrou du contrat, revalidation du plan contre les soldes actuels, reçu séquentiel, allocations et registre. */
  private async confirmInTx(tx: DbLike, a: Actor, paymentId: string) {
    const r = this.repo(tx), p = await r.byId(paymentId); if (!p) throw notFound();
    await r.lockLease(p.leaseId);
    const cur = await r.byId(paymentId);
    if (!cur || cur.status !== 'DECLARED') throw conflict('Ce paiement n’est plus en attente', 'INVALID_STATE');
    const plan = cur.plan as unknown as PlanLine[], lines = await r.outstanding(cur.leaseId);
    try { validatePlan(plan, lines); } catch { throw conflict('Les soldes ont changé depuis la déclaration : rejetez ce paiement et enregistrez-le à nouveau', 'PLAN_OUTDATED'); }
    const n = await r.nextReceipt(), receipt = `R-${this.ctx.now().getUTCFullYear()}-${String(n).padStart(5, '0')}`;
    await r.addAllocations(plan.map((x) => ({ paymentId, lineId: x.lineId, amount: x.amount })));
    await r.addEntry({ leaseId: cur.leaseId, type: 'PAYMENT', amount: cur.amount, paymentId, actorId: a.id, occurredOn: cur.paidOn });
    await r.update(paymentId, { status: 'CONFIRMED', confirmedById: a.id, confirmedByRole: a.role, confirmedAt: this.ctx.now(), receiptNumber: receipt });
  }
  async confirm(a: Actor, id: string, req: Req) {
    assertManager(a); const p = await this.load(a, id);
    await this.ctx.db.$transaction((tx) => this.confirmInTx(tx, a, id));
    const done = (await this.repo().byId(id))!, ppl = await this.people(p.lease.unit.propertyId, p.lease.tenantId);
    await audit(this.ctx, req, { action: 'payment_confirmed', entity: 'Payment', entityId: id, meta: { reçu: done.receiptNumber, par: a.role } });
    await notify(this.ctx, ppl.all, { type: 'payment', title: 'Paiement confirmé', body: `${done.amount} FCFA encaissés (reçu ${done.receiptNumber}).`, link: '/paiements' });
    return (await this.views([done]))[0];
  }
  async reject(a: Actor, id: string, reason: string, req: Req) {
    assertManager(a); const p = await this.load(a, id);
    if (p.status !== 'DECLARED') throw conflict('Seul un paiement en attente peut être rejeté', 'INVALID_STATE');
    const u = await this.repo().update(id, { status: 'REJECTED', rejectedReason: reason, confirmedById: a.id, confirmedByRole: a.role });
    await audit(this.ctx, req, { action: 'payment_rejected', entity: 'Payment', entityId: id });
    await notify(this.ctx, [p.lease.tenantId, p.declaredById], { type: 'payment', title: 'Paiement rejeté', body: reason, link: '/mon-espace/paiements' });
    return (await this.views([u]))[0];
  }
  /** Correction par écriture inverse (propriétaire) : rien n'est effacé, le registre garde les deux lignes. */
  async reverse(a: Actor, id: string, reason: string, req: Req) {
    if (a.role !== 'OWNER') throw forbidden('Réservé au propriétaire'); const p = await this.load(a, id);
    if (p.status !== 'CONFIRMED') throw conflict('Seul un paiement confirmé peut être annulé', 'INVALID_STATE');
    await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx); await r.lockLease(p.leaseId);
      const cur = await r.byId(id); if (!cur || cur.status !== 'CONFIRMED') throw conflict('Paiement déjà annulé', 'INVALID_STATE');
      const orig = await r.paymentEntry(id), allocs = await r.allocationsOf(id);
      await r.addAllocations(allocs.map((x) => ({ paymentId: id, lineId: x.lineId, amount: -x.amount })));
      await r.addEntry({ leaseId: p.leaseId, type: 'REVERSAL', amount: -p.amount, paymentId: id, reversesId: orig?.id, reason, actorId: a.id, occurredOn: this.ctx.now() });
      await r.update(id, { status: 'REVERSED' });
    });
    await audit(this.ctx, req, { action: 'payment_reversed', entity: 'Payment', entityId: id, meta: { motif: reason } });
    const ppl = await this.people(p.lease.unit.propertyId, p.lease.tenantId);
    await notify(this.ctx, ppl.all, { type: 'payment', title: 'Paiement annulé', body: `Le paiement du ${p.paidOn.toISOString().slice(0, 10)} a été annulé : ${reason}`, link: '/paiements' });
    return this.get(a, id);
  }

  // ---- Signalements du locataire : jamais convertis automatiquement en paiement confirmé ----
  private reportView = (r: Awaited<ReturnType<PaymentsRepository['createReport']>>) => ({ id: r.id, leaseId: r.leaseId, amount: r.amount, paidOn: r.paidOn, mode: r.mode, description: r.description, status: r.status, createdAt: r.createdAt, tenant: r.lease.tenant, unit: `${r.lease.unit.property.name} · ${r.lease.unit.number}` });
  async createReport(a: Actor, d: z.infer<typeof CreateReportDto>, req: Req) {
    if (a.role !== 'TENANT') throw forbidden('Réservé au locataire');
    const lease = await this.repo().lease(d.leaseId); if (!lease) throw notFound(); assertLeaseAccess(a, lease);
    const r = await this.repo().createReport({ leaseId: d.leaseId, reportedById: a.id, amount: d.amount, paidOn: d.paidOn, mode: d.mode, description: d.description });
    await audit(this.ctx, req, { action: 'payment_reported', entity: 'PaymentReport', entityId: r.id });
    const ppl = await this.people(lease.unit.propertyId, lease.tenantId);
    await notify(this.ctx, ppl.managers, { type: 'payment_report', title: 'Paiement signalé non confirmé', body: `${a.name} signale un paiement de ${d.amount} FCFA non enregistré.`, link: '/paiements' });
    return this.reportView(r);
  }
  async listReports(a: Actor, q: z.infer<typeof ListReportsQuery>) { return (await this.repo().listReports({ lease: leaseScope(a), ...(q.status ? { status: q.status } : {}) })).map(this.reportView); }
  async resolveReport(a: Actor, id: string, status: 'RESOLVED' | 'DISMISSED', req: Req) {
    assertManager(a); const r = await this.repo().reportById(id); if (!r) throw notFound(); assertLeaseAccess(a, r.lease);
    if (r.status !== 'OPEN') throw conflict('Signalement déjà traité', 'INVALID_STATE');
    await this.repo().updateReport(id, { status, handledById: a.id });
    await audit(this.ctx, req, { action: 'payment_report_handled', entity: 'PaymentReport', entityId: id, meta: { status } });
    return { id, status };
  }
}
