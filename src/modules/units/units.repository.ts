import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';

const include = { fees: true, leases: { where: { status: { not: 'CLOSED' as const } }, select: { tenant: { select: { name: true } } } } };
export class UnitsRepository {
  constructor(private db: DbLike) {}
  list = (propertyId: string) => this.db.unit.findMany({ where: { propertyId }, include, orderBy: { number: 'asc' } });
  byId = (id: string) => this.db.unit.findUnique({ where: { id }, include });
  many = (ids: string[]) => this.db.unit.findMany({ where: { id: { in: ids } }, select: { id: true, propertyId: true, status: true } });
  create = (data: Prisma.UnitUncheckedCreateInput) => this.db.unit.create({ data, include });
  update = (id: string, data: Prisma.UnitUncheckedUpdateInput) => this.db.unit.update({ where: { id }, data, include });
  replaceFees = async (unitId: string, fees: { label: string; amount: number }[]) => { await this.db.unitFee.deleteMany({ where: { unitId } }); if (fees.length) await this.db.unitFee.createMany({ data: fees.map((f) => ({ ...f, unitId })) }); };
  existingNumbers = async (propertyId: string, numbers: string[]) => (await this.db.unit.findMany({ where: { propertyId, number: { in: numbers } }, select: { number: true } })).map((u) => u.number);
  property = (id: string) => this.db.property.findUnique({ where: { id }, select: { id: true } });
}
