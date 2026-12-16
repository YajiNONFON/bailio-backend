import type { DbLike } from '../../shared/db.js';
export class AuditRepository {
  constructor(private db: DbLike) {}
  list = (limit: number, before?: Date, result?: string) => this.db.auditLog.findMany({ where: { ...(before ? { createdAt: { lt: before } } : {}), ...(result ? { result } : {}) }, orderBy: { createdAt: 'desc' }, take: limit });
  users = (ids: string[]) => this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
}
