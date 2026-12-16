import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
export class AnnouncementsRepository {
  constructor(private db: DbLike) {}
  list = (where: Prisma.AnnouncementWhereInput) => this.db.announcement.findMany({ where, include: { property: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  create = (propertyId: string, authorId: string, title: string, text: string) => this.db.announcement.create({ data: { propertyId, authorId, title, text }, include: { property: { select: { name: true } } } });
  property = (id: string) => this.db.property.findUnique({ where: { id }, select: { id: true } });
  tenantsOf = async (propertyId: string) => (await this.db.lease.findMany({ where: { status: { not: 'CLOSED' }, unit: { propertyId } }, select: { tenantId: true } })).map((l) => l.tenantId);
}
