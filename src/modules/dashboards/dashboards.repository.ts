import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';

export class DashboardsRepository {
  constructor(private db: DbLike) {}
  leases = (where: Prisma.LeaseWhereInput) => this.db.lease.findMany({ where: { ...where, status: { not: 'CLOSED' } }, include: { tenant: { select: { id: true, name: true, phone: true } }, unit: { include: { property: true } } } });
  properties = (where: Prisma.PropertyWhereInput) => this.db.property.findMany({ where, include: { units: { select: { id: true, status: true, rent: true } } }, orderBy: { name: 'asc' } });
  payments = (leaseIds: string[], from: Date) => this.db.ledgerEntry.findMany({ where: { leaseId: { in: leaseIds }, type: { in: ['PAYMENT', 'REVERSAL'] }, occurredOn: { gte: from } }, select: { amount: true, occurredOn: true } });
  expenses = (propertyIds: string[] | null, from: Date) => this.db.expense.findMany({ where: { status: 'ACTIVE', spentOn: { gte: from }, ...(propertyIds ? { propertyId: { in: propertyIds } } : {}) }, select: { amount: true, spentOn: true } });
  upcomingInstallments = (leaseIds: string[], from: Date, to: Date) => this.db.installment.findMany({ where: { leaseId: { in: leaseIds }, cancelled: false, dueOn: { gte: from, lte: to } }, include: { lines: { include: { allocations: { select: { amount: true } } } } }, orderBy: { dueOn: 'asc' } });
  declared = (leaseIds: string[]) => this.db.payment.findMany({ where: { leaseId: { in: leaseIds }, status: 'DECLARED' }, include: { lease: { include: { tenant: { select: { name: true } }, unit: { select: { number: true, property: { select: { name: true } } } } } } }, take: 10, orderBy: { createdAt: 'desc' } });
  tenantPayments = (tenantId: string) => this.db.payment.findMany({ where: { lease: { tenantId } }, include: { lease: { select: { unit: { select: { number: true, property: { select: { name: true } } } } } } }, orderBy: { createdAt: 'desc' }, take: 8 });
  entries = (leaseIds: string[], type: 'ADVANCE_IN' | 'DEPOSIT_IN') => this.db.ledgerEntry.findMany({ where: { leaseId: { in: leaseIds }, type }, select: { amount: true } });
}
