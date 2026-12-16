import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
const include = { unit: { include: { property: { select: { name: true } } } }, _count: { select: { comments: true } } };
export class IncidentsRepository {
  constructor(private db: DbLike) {}
  list = (where: Prisma.IncidentWhereInput) => this.db.incident.findMany({ where, include, orderBy: { createdAt: 'desc' }, take: 300 });
  byId = (id: string) => this.db.incident.findUnique({ where: { id }, include });
  create = (data: Prisma.IncidentUncheckedCreateInput) => this.db.incident.create({ data, include });
  setStatus = (id: string, status: 'SIGNALE' | 'PRIS_EN_COMPTE' | 'EN_COURS' | 'RESOLU') => this.db.incident.update({ where: { id }, data: { status }, include });
  comments = (incidentId: string) => this.db.incidentComment.findMany({ where: { incidentId }, orderBy: { createdAt: 'asc' } });
  addComment = (incidentId: string, authorId: string, text: string) => this.db.incidentComment.create({ data: { incidentId, authorId, text } });
  users = (ids: string[]) => this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, role: true } });
  unit = (id: string) => this.db.unit.findUnique({ where: { id }, select: { id: true, propertyId: true } });
  openLease = (unitId: string) => this.db.lease.findFirst({ where: { unitId, status: { not: 'CLOSED' } }, select: { tenantId: true } });
  tenantLease = (unitId: string, tenantId: string) => this.db.lease.findFirst({ where: { unitId, tenantId, status: { not: 'CLOSED' } }, select: { id: true } });
  managers = async (propertyId: string) => ({ owners: (await this.db.user.findMany({ where: { role: 'OWNER', active: true }, select: { id: true } })).map((u) => u.id), agencies: (await this.db.agencyAssignment.findMany({ where: { propertyId, status: 'ACTIVE' }, select: { agencyId: true } })).map((a) => a.agencyId) });
}
