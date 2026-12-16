import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
import { LedgerRepository } from '../ledger/ledger.repository.js';
import type { LineBalance } from './domain/allocation.js';

const include = { lease: { include: { tenant: { select: { id: true, name: true } }, unit: { include: { property: { select: { id: true, name: true } } } } } } };
export class PaymentsRepository {
  constructor(private db: DbLike) {}
  lease = (id: string) => this.db.lease.findUnique({ where: { id }, include: { unit: { select: { propertyId: true, number: true } } } });
  byId = (id: string) => this.db.payment.findUnique({ where: { id }, include });
  byKey = (key: string) => this.db.payment.findUnique({ where: { idempotencyKey: key }, include });
  list = (where: Prisma.PaymentWhereInput) => this.db.payment.findMany({ where, include, orderBy: { createdAt: 'desc' }, take: 500 });
  create = (data: Prisma.PaymentUncheckedCreateInput) => this.db.payment.create({ data, include });
  update = (id: string, data: Prisma.PaymentUncheckedUpdateInput) => this.db.payment.update({ where: { id }, data, include });
  lockLease = (id: string) => this.db.$queryRaw`SELECT id FROM "Lease" WHERE id = ${id} FOR UPDATE`;
  nextReceipt = async () => { const [r] = await this.db.$queryRaw<{ n: bigint }[]>`SELECT nextval('receipt_seq') AS n`; return Number(r.n); };
  addAllocations = (data: { paymentId: string; lineId: string; amount: number }[]) => this.db.paymentAllocation.createMany({ data });
  allocationsOf = (paymentId: string) => this.db.paymentAllocation.findMany({ where: { paymentId } });
  addEntry = (data: Prisma.LedgerEntryUncheckedCreateInput) => this.db.ledgerEntry.create({ data });
  paymentEntry = (paymentId: string) => this.db.ledgerEntry.findFirst({ where: { paymentId, type: 'PAYMENT' } });
  users = (ids: string[]) => this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, role: true } });
  managers = async (propertyId: string) => ({ owners: (await this.db.user.findMany({ where: { role: 'OWNER', active: true }, select: { id: true } })).map((u) => u.id), agencies: (await this.db.agencyAssignment.findMany({ where: { propertyId, status: 'ACTIVE' }, select: { agencyId: true } })).map((a) => a.agencyId) });
  /** Lignes encore dues (échéances non annulées), avec reste dû recalculé depuis les affectations. */
  outstanding = async (leaseId: string): Promise<LineBalance[]> => {
    const l = new LedgerRepository(this.db), [insts, sums] = await Promise.all([l.installments(leaseId), l.sums(leaseId)]);
    return insts.filter((i) => !i.cancelled).flatMap((i) => i.lines.map((ln) => ({ lineId: ln.id, installmentId: i.id, periodStart: i.periodStart, type: ln.type, position: ln.position, remaining: ln.amount - (sums.get(ln.id) ?? 0) }))).filter((x) => x.remaining > 0);
  };
  createReport = (data: Prisma.PaymentReportUncheckedCreateInput) => this.db.paymentReport.create({ data, include: { lease: { include: { tenant: { select: { id: true, name: true } }, unit: { include: { property: { select: { name: true } } } } } } } });
  listReports = (where: Prisma.PaymentReportWhereInput) => this.db.paymentReport.findMany({ where, include: { lease: { include: { tenant: { select: { id: true, name: true } }, unit: { include: { property: { select: { name: true } } } } } } }, orderBy: { createdAt: 'desc' }, take: 300 });
  reportById = (id: string) => this.db.paymentReport.findUnique({ where: { id }, include: { lease: { include: { unit: { select: { propertyId: true } } } } } });
  updateReport = (id: string, data: Prisma.PaymentReportUncheckedUpdateInput) => this.db.paymentReport.update({ where: { id }, data });
}
