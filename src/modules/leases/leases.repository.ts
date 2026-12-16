import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
import type { PlannedInstallment } from './domain/schedule.js';

const include = { terms: { orderBy: { effectiveOn: 'asc' as const } }, tenant: { select: { id: true, name: true, phone: true } }, unit: { include: { property: { select: { id: true, name: true, toleranceDays: true } } } }, settlement: true };
export type LeaseRow = NonNullable<Awaited<ReturnType<LeasesRepository['byId']>>>;
export class LeasesRepository {
  constructor(private db: DbLike) {}
  byId = (id: string) => this.db.lease.findUnique({ where: { id }, include });
  list = (where: Prisma.LeaseWhereInput) => this.db.lease.findMany({ where, include, orderBy: { createdAt: 'desc' } });
  lockUnit = (id: string) => this.db.$queryRaw`SELECT id FROM "Unit" WHERE id = ${id} FOR UPDATE`;
  lockLease = (id: string) => this.db.$queryRaw`SELECT id FROM "Lease" WHERE id = ${id} FOR UPDATE`;
  unit = (id: string) => this.db.unit.findUnique({ where: { id }, include: { fees: true, property: { select: { dueDay: true } } } });
  tenant = (id: string) => this.db.user.findFirst({ where: { id, role: 'TENANT', active: true }, select: { id: true, createdById: true } });
  tenantInScope = (tenantId: string, propertyIds: string[]) => this.db.lease.findFirst({ where: { tenantId, unit: { propertyId: { in: propertyIds } } }, select: { id: true } });
  createLease = (data: Prisma.LeaseUncheckedCreateInput) => this.db.lease.create({ data });
  createTerm = (data: Prisma.LeaseTermUncheckedCreateInput) => this.db.leaseTerm.create({ data });
  createOccupancy = (data: Prisma.OccupancyUncheckedCreateInput) => this.db.occupancy.create({ data });
  setUnitStatus = (id: string, status: 'LIBRE' | 'OCCUPEE' | 'DEPART_EN_COURS' | 'EN_TRAVAUX') => this.db.unit.update({ where: { id }, data: { status } });
  updateLease = (id: string, data: Prisma.LeaseUncheckedUpdateInput) => this.db.lease.update({ where: { id }, data });
  installmentStarts = async (leaseId: string) => new Set((await this.db.installment.findMany({ where: { leaseId }, select: { periodStart: true } })).map((i) => i.periodStart.getTime()));
  createInstallment = (leaseId: string, p: PlannedInstallment) => this.db.installment.create({ data: { leaseId, periodStart: p.periodStart, periodEnd: p.periodEnd, dueOn: p.dueOn, lines: { create: p.lines } } });
  /** Échéances futures sans aucune affectation : seules celles-ci peuvent être régénérées (le passé n'est jamais réécrit). */
  deleteFutureUnallocated = async (leaseId: string, from: Date) => {
    const ids = (await this.db.installment.findMany({ where: { leaseId, periodStart: { gte: from }, lines: { none: { allocations: { some: {} } } } }, select: { id: true } })).map((i) => i.id);
    if (ids.length) { await this.db.installmentLine.deleteMany({ where: { installmentId: { in: ids } } }); await this.db.installment.deleteMany({ where: { id: { in: ids } } }); }
    return ids.length;
  };
  cancelAfter = (leaseId: string, departed: Date) => this.db.installment.updateMany({ where: { leaseId, periodStart: { gt: departed }, lines: { none: { allocations: { some: {} } } } }, data: { cancelled: true } });
  openOccupancy = (leaseId: string) => this.db.occupancy.findFirst({ where: { leaseId, departedOn: null } });
  updateOccupancy = (id: string, data: Prisma.OccupancyUncheckedUpdateInput) => this.db.occupancy.update({ where: { id }, data });
  createSettlement = (data: Prisma.ExitSettlementUncheckedCreateInput) => this.db.exitSettlement.create({ data });
  addEntries = (data: Prisma.LedgerEntryUncheckedCreateInput[]) => this.db.ledgerEntry.createMany({ data });
  otherOpenLeases = (tenantId: string, exceptId: string) => this.db.lease.count({ where: { tenantId, status: { not: 'CLOSED' }, id: { not: exceptId } } });
  deactivateUser = (id: string) => this.db.user.update({ where: { id }, data: { active: false } });
  revokeSessions = (userId: string) => this.db.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  managers = async (propertyId: string) => ({ owners: (await this.db.user.findMany({ where: { role: 'OWNER', active: true }, select: { id: true } })).map((u) => u.id), agencies: (await this.db.agencyAssignment.findMany({ where: { propertyId, status: 'ACTIVE' }, select: { agencyId: true } })).map((a) => a.agencyId) });
}
