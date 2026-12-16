import type { Actor, Ctx } from '../../shared/context.js';
import { notFound } from '../../shared/errors.js';
import { assertManager, assertProperty } from '../../shared/policy.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { OccupanciesRepository } from './occupancies.repository.js';
import type { OccupancyView } from './occupancies.types.js';

/** Historique d'occupation d'une unité : jamais supprimé, un départ ne retire aucune donnée. */
export class OccupanciesService {
  private repo: OccupanciesRepository; private ledger: LedgerService;
  constructor(private ctx: Ctx) { this.repo = new OccupanciesRepository(ctx.db); this.ledger = new LedgerService(ctx); }
  async list(a: Actor, unitId: string): Promise<OccupancyView[]> {
    assertManager(a); const u = await this.repo.unit(unitId); if (!u) throw notFound(); assertProperty(a, u.propertyId);
    return Promise.all((await this.repo.list(unitId)).map(async (o) => {
      const s = await this.ledger.snapshot(o.leaseId), collected = s.installments.reduce((t, i) => t + i.paid, 0);
      return { id: o.id, unitId, leaseId: o.leaseId, tenant: o.lease.tenant, enteredOn: o.enteredOn, expectedDepartureOn: o.expectedDepartureOn, departedOn: o.departedOn, current: !o.departedOn, collected, unpaid: s.unpaid };
    }));
  }
}
