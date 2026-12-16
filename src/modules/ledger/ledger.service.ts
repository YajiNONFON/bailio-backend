import type { Actor, Ctx } from '../../shared/context.js';
import type { DbLike } from '../../shared/db.js';
import { notFound } from '../../shared/errors.js';
import { assertLeaseAccess } from '../../shared/policy.js';
import { LedgerRepository } from './ledger.repository.js';
import { buildSnapshot, type Snapshot } from './domain/snapshot.js';

export class LedgerService {
  constructor(private ctx: Ctx) {}
  /** Photo financière d'un contrat à l'instant `now`. */
  async snapshot(leaseId: string, db: DbLike = this.ctx.db): Promise<Snapshot> {
    const r = new LedgerRepository(db), lease = await r.lease(leaseId);
    if (!lease) throw notFound();
    const [installments, sums, entries] = await Promise.all([r.installments(leaseId), r.sums(leaseId), r.entries(leaseId)]);
    return buildSnapshot({ installments, sums, entries, leaseStart: lease.startedOn, now: this.ctx.now(), toleranceDays: lease.unit.property.toleranceDays });
  }
  async forActor(a: Actor, leaseId: string) {
    const r = new LedgerRepository(this.ctx.db), lease = await r.lease(leaseId);
    if (!lease) throw notFound();
    assertLeaseAccess(a, lease);
    return { snapshot: await this.snapshot(leaseId), entries: await r.entries(leaseId) };
  }
}
