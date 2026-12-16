import type { DbLike } from '../../shared/db.js';

export class AssignmentsRepository {
  constructor(private db: DbLike) {}
  list = (propertyId: string) => this.db.agencyAssignment.findMany({ where: { propertyId }, include: { agency: { select: { name: true } } }, orderBy: { startedOn: 'desc' } });
  byId = (id: string) => this.db.agencyAssignment.findUnique({ where: { id } });
  active = (propertyId: string) => this.db.agencyAssignment.findFirst({ where: { propertyId, status: 'ACTIVE' } });
  agency = (id: string) => this.db.user.findFirst({ where: { id, role: 'AGENCY', active: true }, select: { id: true, name: true } });
  create = (propertyId: string, agencyId: string, assignedById: string) => this.db.agencyAssignment.create({ data: { propertyId, agencyId, assignedById }, include: { agency: { select: { name: true } } } });
  end = (id: string, endedById: string) => this.db.agencyAssignment.update({ where: { id }, data: { status: 'ENDED', endedOn: new Date(), endedById }, include: { agency: { select: { name: true } } } });
  propertyExists = (id: string) => this.db.property.findUnique({ where: { id }, select: { id: true, name: true } });
}
