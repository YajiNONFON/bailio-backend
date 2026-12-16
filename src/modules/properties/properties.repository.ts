import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';

export class PropertiesRepository {
  constructor(private db: DbLike) {}
  list = (where: Prisma.PropertyWhereInput) => this.db.property.findMany({ where, orderBy: { name: 'asc' }, include: { units: { select: { status: true } }, assignments: { where: { status: 'ACTIVE' }, include: { agency: { select: { id: true, name: true } } } } } });
  byId = (id: string) => this.db.property.findUnique({ where: { id }, include: { units: { select: { status: true } }, assignments: { where: { status: 'ACTIVE' }, include: { agency: { select: { id: true, name: true } } } } } });
  create = (data: Prisma.PropertyCreateInput) => this.db.property.create({ data });
  update = (id: string, data: Prisma.PropertyUpdateInput) => this.db.property.update({ where: { id }, data });
}
