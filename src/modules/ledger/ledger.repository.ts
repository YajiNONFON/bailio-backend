import type { DbLike } from '../../shared/db.js';

export class LedgerRepository {
  constructor(private db: DbLike) {}
  installments = (leaseId: string) => this.db.installment.findMany({ where: { leaseId }, include: { lines: true }, orderBy: { periodStart: 'asc' } });
  sums = async (leaseId: string) => {
    const g = await this.db.paymentAllocation.groupBy({ by: ['lineId'], where: { line: { installment: { leaseId } } }, _sum: { amount: true } });
    return new Map(g.map((x) => [x.lineId, x._sum.amount ?? 0]));
  };
  entries = (leaseId: string) => this.db.ledgerEntry.findMany({ where: { leaseId }, orderBy: { createdAt: 'asc' } });
  lease = (id: string) => this.db.lease.findUnique({ where: { id }, include: { unit: { select: { propertyId: true, property: { select: { toleranceDays: true } } } } } });
}
