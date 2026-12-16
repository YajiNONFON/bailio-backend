import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import type { DbLike } from '../../shared/db.js';
import { Prisma } from '../../shared/db.js';
import { addDays, addMonths, day } from '../../shared/dates.js';
import { conflict, forbidden, notFound, unprocessable } from '../../shared/errors.js';
import { assertLeaseAccess, assertManager, assertOwner, assertProperty, leaseScope } from '../../shared/policy.js';
import { audit, notify } from '../../shared/audit.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { UsersService } from '../users/users.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { LeasesRepository, type LeaseRow } from './leases.repository.js';
import { MONTHS_PER, planSchedule, termAt, type Fee, type Term } from './domain/schedule.js';
import { rentChangeEffectiveOn } from './domain/rent.js';
import { exitSettlement } from './domain/advance.js';
import type { LeaseView } from './leases.types.js';
import type { CreateLeaseDto, DepartureDto, ListLeasesQuery, NoticeDto, RenewDto, RentChangeDto } from './leases.dto.js';

type Req = Parameters<typeof audit>[1];
const toTerms = (l: LeaseRow): Term[] => l.terms.map((t) => ({ rent: t.rent, fees: t.fees as unknown as Fee[], periodicity: t.periodicity, dueDay: t.dueDay, effectiveOn: t.effectiveOn, endsOn: t.endsOn }));

export class LeasesService {
  private ledger: LedgerService; private users: UsersService;
  constructor(private ctx: Ctx) { this.ledger = new LedgerService(ctx); this.users = new UsersService(ctx); }
  private repo = (db: DbLike = this.ctx.db) => new LeasesRepository(db);

  /** Crée les échéances manquantes jusqu'à la période en cours + la suivante (+ `extraPeriods` pour un paiement d'avance). */
  async ensureInstallments(leaseId: string, extraPeriods = 0, db: DbLike = this.ctx.db) {
    const r = this.repo(db), l = await r.byId(leaseId); if (!l) throw notFound();
    const terms = toTerms(l), now = this.ctx.now();
    const base = l.status === 'CLOSED' && l.closedOn ? l.closedOn : day(now.getTime() > l.startedOn.getTime() ? now : l.startedOn);
    const step = MONTHS_PER[termAt(terms, base).periodicity];
    const until = addMonths(base, step * (1 + extraPeriods));
    const have = await r.installmentStarts(leaseId);
    for (const p of planSchedule({ leaseStart: l.startedOn, terms, until })) {
      if (have.has(p.periodStart.getTime())) continue;
      try { await r.createInstallment(leaseId, p); } catch (e) { if ((e as { code?: string }).code !== 'P2002') throw e; }
    }
  }
  private async view(l: LeaseRow): Promise<LeaseView> {
    const s = await this.ledger.snapshot(l.id), now = this.ctx.now(), t = termAt(toTerms(l), now);
    return {
      id: l.id, status: l.status, startedOn: l.startedOn, endsOn: l.endsOn, dueDay: t.dueDay, periodicity: t.periodicity, rent: t.rent, fees: t.fees, advanceAmount: l.advanceAmount, depositAmount: l.depositAmount,
      noticeGivenOn: l.noticeGivenOn, expectedDepartureOn: l.expectedDepartureOn, closedOn: l.closedOn, tenant: l.tenant,
      unit: { id: l.unit.id, number: l.unit.number, type: l.unit.type, propertyId: l.unit.propertyId, propertyName: l.unit.property.name },
      paidUntil: s.paidUntil, overduePeriods: s.overduePeriods, unpaid: s.unpaid, advance: s.advance, expiredStillOccupied: !!l.endsOn && l.endsOn.getTime() < now.getTime() && l.status !== 'CLOSED',
    };
  }
  private async load(a: Actor, id: string) { const l = await this.repo().byId(id); if (!l) throw notFound(); assertLeaseAccess(a, l); return l; }

  async list(a: Actor, q: z.infer<typeof ListLeasesQuery>) {
    const rows = await this.repo().list({ ...leaseScope(a), ...(q.propertyId ? { unit: { propertyId: q.propertyId } } : {}), ...(q.status ? { status: q.status } : {}) });
    for (const l of rows) if (l.status !== 'CLOSED') await this.ensureInstallments(l.id);
    const views = await Promise.all(rows.map((l) => this.view(l)));
    return q.late === 'true' ? views.filter((v) => v.overduePeriods > 0) : views;
  }
  async get(a: Actor, id: string) {
    const l = await this.load(a, id);
    if (l.status !== 'CLOSED') await this.ensureInstallments(id);
    const fresh = (await this.repo().byId(id))!, s = await this.ledger.snapshot(id);
    return { lease: await this.view(fresh), installments: s.installments, terms: fresh.terms, settlement: fresh.settlement };
  }

  async create(a: Actor, d: z.infer<typeof CreateLeaseDto>, req: Req) {
    assertManager(a);
    const unit = await this.repo().unit(d.unitId); if (!unit) throw notFound('Unité introuvable');
    assertProperty(a, unit.propertyId);
    if (!(await new SettingsService(this.ctx).get()).periodicities[d.periodicity]) throw unprocessable('Cette périodicité est désactivée dans les paramètres', 'PERIODICITY_DISABLED');
    if (d.endsOn && d.endsOn.getTime() <= d.startedOn.getTime()) throw unprocessable('La date de fin doit suivre la date d’entrée', 'INVALID_DATES');
    const endsOn = d.endsOn ?? (d.periodicity === 'ANNUELLE' ? addDays(addMonths(d.startedOn, 12), -1) : null);
    const result = await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx); await r.lockUnit(unit.id);
      const u = await r.unit(unit.id);
      if (!u || u.status !== 'LIBRE') throw conflict('Cette unité n’est pas disponible', 'UNIT_NOT_AVAILABLE');
      let tenantId: string, oneTime: { oneTimePassword: string; expiresAt: Date } | undefined;
      if ('existingId' in d.tenant) {
        const t = await r.tenant(d.tenant.existingId); if (!t) throw notFound('Locataire introuvable');
        if (a.role === 'AGENCY' && t.createdById !== a.id && !(await r.tenantInScope(t.id, a.propertyIds ?? []))) throw notFound('Locataire introuvable');
        tenantId = t.id;
      } else {
        const c = await this.users.createManaged(a, { role: 'TENANT', ...d.tenant }, tx); tenantId = c.user.id; oneTime = c;
      }
      const rent = d.rent ?? u.rent, fees = d.fees ?? u.fees.map((f) => ({ label: f.label, amount: f.amount }));
      const advanceAmount = d.advanceAmount ?? u.rent * u.advanceMonths, depositAmount = d.depositAmount ?? u.deposit;
      // Jour d'échéance : celui du contrat s'il est fourni (null = date d'entrée), sinon la règle par défaut de la maison.
      const dueDay = d.dueDay !== undefined ? d.dueDay : u.property.dueDay;
      const lease = await r.createLease({ unitId: u.id, tenantId, startedOn: d.startedOn, dueDay, periodicity: d.periodicity, advanceAmount, depositAmount, endsOn, createdById: a.id });
      await r.createTerm({ leaseId: lease.id, rent, fees: fees as unknown as Prisma.InputJsonValue, periodicity: d.periodicity, dueDay, effectiveOn: d.startedOn, endsOn, reason: 'Contrat initial', createdById: a.id });
      await r.createOccupancy({ unitId: u.id, tenantId, leaseId: lease.id, enteredOn: d.startedOn });
      await r.setUnitStatus(u.id, 'OCCUPEE');
      if (d.entryPaid) await r.addEntries([...(advanceAmount > 0 ? [{ leaseId: lease.id, type: 'ADVANCE_IN' as const, amount: advanceAmount, actorId: a.id, occurredOn: d.startedOn, reason: 'Conditions d’entrée' }] : []), ...(depositAmount > 0 ? [{ leaseId: lease.id, type: 'DEPOSIT_IN' as const, amount: depositAmount, actorId: a.id, occurredOn: d.startedOn, reason: 'Conditions d’entrée' }] : [])]);
      await this.ensureInstallments(lease.id, 0, tx);
      return { id: lease.id, oneTime };
    }).catch((e) => { if ((e as { code?: string }).code === 'P2002') throw conflict('Cette unité a déjà un contrat actif', 'UNIT_NOT_AVAILABLE'); throw e; });
    await audit(this.ctx, req, { action: 'lease_created', entity: 'Lease', entityId: result.id });
    const m = await this.repo().managers(unit.propertyId);
    await notify(this.ctx, [...m.owners, ...m.agencies].filter((x) => x !== a.id), { type: 'lease', title: 'Nouveau contrat', body: `Un contrat a été créé pour l’unité ${unit.number}.`, link: `/contrats/${result.id}` });
    return { ...(await this.get(a, result.id)), oneTimePassword: result.oneTime?.oneTimePassword, oneTimePasswordExpiresAt: result.oneTime?.expiresAt };
  }

  /** Préavis : le contrat passe en « fin en cours », l'unité reste occupée jusqu'au départ effectif. */
  async notice(a: Actor, id: string, d: z.infer<typeof NoticeDto>, req: Req) {
    assertManager(a); const l = await this.load(a, id);
    if (l.status !== 'ACTIVE') throw conflict('Un préavis est déjà enregistré ou le contrat est clôturé', 'INVALID_STATE');
    if (d.expectedDepartureOn.getTime() < l.startedOn.getTime()) throw unprocessable('Date de départ antérieure à l’entrée', 'INVALID_DATES');
    await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx);
      await r.updateLease(id, { status: 'ENDING', noticeGivenOn: day(this.ctx.now()), expectedDepartureOn: d.expectedDepartureOn });
      await r.setUnitStatus(l.unitId, 'DEPART_EN_COURS');
      const o = await r.openOccupancy(id); if (o) await r.updateOccupancy(o.id, { expectedDepartureOn: d.expectedDepartureOn });
    });
    await audit(this.ctx, req, { action: 'lease_notice', entity: 'Lease', entityId: id });
    return this.get(a, id);
  }
  /** Renouvellement / prolongation : nouvelle période de conditions sur le MÊME contrat (jamais deux contrats actifs). */
  async renew(a: Actor, id: string, d: z.infer<typeof RenewDto>, req: Req) {
    assertOwner(a); const l = await this.load(a, id);
    if (l.status === 'CLOSED') throw conflict('Contrat clôturé', 'INVALID_STATE');
    if (!l.endsOn) throw unprocessable('Ce contrat n’a pas de date de fin : rien à renouveler', 'NOT_FIXED_TERM');
    if (d.newEndsOn.getTime() <= l.endsOn.getTime()) throw unprocessable('La nouvelle fin doit dépasser la fin actuelle', 'INVALID_DATES');
    const cur = termAt(toTerms(l), l.endsOn);
    await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx);
      await r.createTerm({ leaseId: id, rent: d.rent ?? cur.rent, fees: cur.fees as unknown as Prisma.InputJsonValue, periodicity: cur.periodicity, dueDay: cur.dueDay, effectiveOn: addDays(l.endsOn!, 1), endsOn: d.newEndsOn, reason: d.reason ?? 'Renouvellement', createdById: a.id });
      await r.updateLease(id, { endsOn: d.newEndsOn, ...(l.status === 'ENDING' && !l.noticeGivenOn ? { status: 'ACTIVE' } : {}) });
    });
    await audit(this.ctx, req, { action: 'lease_renewed', entity: 'Lease', entityId: id });
    await this.ensureInstallments(id);
    return this.get(a, id);
  }
  /** Changement de loyer : jamais rétroactif, anciennes conditions conservées. */
  async changeRent(a: Actor, id: string, d: z.infer<typeof RentChangeDto>, req: Req) {
    assertOwner(a); const l = await this.load(a, id);
    if (l.status === 'CLOSED') throw conflict('Contrat clôturé', 'INVALID_STATE');
    if (l.endsOn) throw unprocessable('Le loyer d’un contrat à durée déterminée change au renouvellement', 'RENT_CHANGE_AT_RENEWAL');
    const terms = toTerms(l), cur = termAt(terms, this.ctx.now());
    const effectiveOn = rentChangeEffectiveOn({ leaseStart: l.startedOn, terms, now: this.ctx.now(), endsOn: l.endsOn });
    await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx); await r.lockLease(id);
      await r.createTerm({ leaseId: id, rent: d.newRent, fees: cur.fees as unknown as Prisma.InputJsonValue, periodicity: cur.periodicity, dueDay: cur.dueDay, effectiveOn, endsOn: null, reason: d.reason ?? 'Changement de loyer', createdById: a.id });
      await r.deleteFutureUnallocated(id, effectiveOn);
    });
    await this.ensureInstallments(id);
    await audit(this.ctx, req, { action: 'rent_changed', entity: 'Lease', entityId: id, meta: { ancien: cur.rent, nouveau: d.newRent, effetLe: effectiveOn.toISOString().slice(0, 10) } });
    await notify(this.ctx, [l.tenantId], { type: 'lease', title: 'Loyer modifié', body: `Votre nouveau loyer s’applique à partir du ${effectiveOn.toISOString().slice(0, 10)}.`, link: '/mon-espace/contrats' });
    return this.get(a, id);
  }

  private async computeSettlement(l: LeaseRow, departedOn: Date, repairs: number) {
    const s = await this.ledger.snapshot(l.id);
    const due = new Set(s.installments.filter((i) => !i.cancelled && i.dueOn.getTime() <= departedOn.getTime()).map((i) => i.id));
    let unpaidRent = 0, unpaidFees = 0;
    for (const i of s.installments) if (due.has(i.id)) for (const ln of i.lines) { if (ln.type === 'RENT') unpaidRent += ln.remaining; else unpaidFees += ln.remaining; }
    return exitSettlement({ advance: s.advance.initial, deposit: s.depositReceived, unpaidRent, unpaidFees, repairs });
  }
  async exitPreview(a: Actor, id: string, q: { departedOn?: Date; repairs: number }) {
    assertManager(a); const l = await this.load(a, id);
    return { settlement: await this.computeSettlement(l, q.departedOn ?? day(this.ctx.now()), q.repairs) };
  }
  /** Départ effectif (propriétaire) : décompte définitif, clôture du contrat, unité libérée, historique conservé. */
  async confirmDeparture(a: Actor, id: string, d: z.infer<typeof DepartureDto>, req: Req) {
    assertOwner(a); const l = await this.load(a, id);
    if (l.status === 'CLOSED') throw conflict('Départ déjà confirmé', 'INVALID_STATE');
    if (d.departedOn.getTime() < l.startedOn.getTime()) throw unprocessable('Départ antérieur à l’entrée', 'INVALID_DATES');
    const st = await this.computeSettlement(l, d.departedOn, d.repairs);
    await this.ctx.db.$transaction(async (tx) => {
      const r = this.repo(tx); await r.lockLease(id);
      await r.createSettlement({ leaseId: id, advance: st.advance, unpaidRent: st.unpaidRent, unpaidFees: st.unpaidFees, advanceApplied: st.advanceApplied, advanceRefund: st.advanceRefund, tenantOwes: st.tenantOwes, deposit: st.deposit, repairs: d.repairs, depositRefund: st.depositRefund, notes: d.notes, departedOn: d.departedOn, confirmedById: a.id });
      await r.addEntries([
        ...(st.advanceApplied > 0 ? [{ leaseId: id, type: 'ADVANCE_APPLIED' as const, amount: -st.advanceApplied, actorId: a.id, occurredOn: d.departedOn, reason: 'Imputation de l’avance aux impayés' }] : []),
        ...(st.advanceRefund > 0 ? [{ leaseId: id, type: 'EXIT_REFUND' as const, amount: -st.advanceRefund, actorId: a.id, occurredOn: d.departedOn, reason: 'Avance restituée' }] : []),
        ...(st.depositRetained > 0 ? [{ leaseId: id, type: 'DEPOSIT_RETAINED' as const, amount: -st.depositRetained, actorId: a.id, occurredOn: d.departedOn, reason: 'Remise en état' }] : []),
        ...(st.depositRefund > 0 ? [{ leaseId: id, type: 'DEPOSIT_REFUND' as const, amount: -st.depositRefund, actorId: a.id, occurredOn: d.departedOn, reason: 'Caution restituée' }] : []),
      ]);
      await r.updateLease(id, { status: 'CLOSED', closedOn: d.departedOn });
      const o = await r.openOccupancy(id); if (o) await r.updateOccupancy(o.id, { departedOn: d.departedOn, confirmedById: a.id });
      await r.cancelAfter(id, d.departedOn);
      await r.setUnitStatus(l.unitId, 'LIBRE');
      if ((await r.otherOpenLeases(l.tenantId, id)) === 0) { await r.deactivateUser(l.tenantId); await r.revokeSessions(l.tenantId); }
    });
    await audit(this.ctx, req, { action: 'departure_confirmed', entity: 'Lease', entityId: id, meta: { net: st.netToTenant } });
    return { ...(await this.get(a, id)), computed: st };
  }
  forbiddenIfTenantWrites(a: Actor) { if (a.role === 'TENANT') throw forbidden(); }
}
