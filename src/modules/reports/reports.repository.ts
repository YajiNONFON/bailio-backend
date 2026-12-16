import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';

const instInclude = { lines: { include: { allocations: { include: { payment: { select: { id: true, paidOn: true, mode: true, receiptNumber: true } } } } } } };
export class ReportsRepository {
  constructor(private db: DbLike) {}
  leases = (where: Prisma.LeaseWhereInput) => this.db.lease.findMany({ where, include: { tenant: { select: { id: true, name: true } }, unit: { include: { property: { select: { id: true, name: true } } } } }, orderBy: { startedOn: 'asc' } });
  installments = (leaseIds: string[], dueFrom?: Date, dueTo?: Date) => this.db.installment.findMany({ where: { leaseId: { in: leaseIds }, ...(dueFrom || dueTo ? { dueOn: { ...(dueFrom ? { gte: dueFrom } : {}), ...(dueTo ? { lte: dueTo } : {}) } } : {}) }, include: instInclude, orderBy: { periodStart: 'asc' } });
  entries = (leaseIds: string[], types: ('ADVANCE_IN' | 'DEPOSIT_IN')[], from: Date, to: Date) => this.db.ledgerEntry.findMany({ where: { leaseId: { in: leaseIds }, type: { in: types }, occurredOn: { gte: from, lte: to } } });
  settlements = (leaseIds: string[], from: Date, to: Date) => this.db.exitSettlement.findMany({ where: { leaseId: { in: leaseIds }, departedOn: { gte: from, lte: to } } });
  expenses = (propertyIds: string[] | null, from: Date, to: Date) => this.db.expense.findMany({ where: { status: 'ACTIVE', spentOn: { gte: from, lte: to }, ...(propertyIds ? { propertyId: { in: propertyIds } } : {}) } });
  properties = (where: Prisma.PropertyWhereInput) => this.db.property.findMany({ where, select: { id: true, name: true } });
}
