import type { DbLike } from '../../shared/db.js';
export class OccupanciesRepository {
  constructor(private db: DbLike) {}
  unit = (id: string) => this.db.unit.findUnique({ where: { id }, select: { id: true, propertyId: true } });
  list = (unitId: string) => this.db.occupancy.findMany({ where: { unitId }, orderBy: { enteredOn: 'desc' }, include: { lease: { select: { tenant: { select: { id: true, name: true } } } } } });
}
