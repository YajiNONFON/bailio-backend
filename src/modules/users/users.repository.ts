import type { DbLike } from '../../shared/db.js';
import type { Role } from '../../generated/enums.js';

const select = { id: true, role: true, name: true, identifier: true, phone: true, email: true, active: true, mustChangePassword: true, lastLoginAt: true, createdAt: true } as const;
export class UsersRepository {
  constructor(private db: DbLike) {}
  list = (role?: Role) => this.db.user.findMany({ where: { role: role ?? { in: ['AGENCY', 'TENANT'] } }, select, orderBy: { name: 'asc' } });
  listTenantsOf = (propertyIds: string[]) => this.db.user.findMany({ where: { role: 'TENANT', leases: { some: { unit: { propertyId: { in: propertyIds } } } } }, select, orderBy: { name: 'asc' } });
  byId = (id: string) => this.db.user.findUnique({ where: { id }, select: { ...select, passwordHash: false } });
  byIdentifier = (identifier: string) => this.db.user.findUnique({ where: { identifier }, select: { id: true } });
  create = (d: { role: Role; name: string; identifier: string; phone?: string; email?: string; passwordHash: string; oneTimeExpiresAt: Date; createdById: string }) => this.db.user.create({ data: { ...d, mustChangePassword: true }, select });
  setPassword = (id: string, passwordHash: string, oneTimeExpiresAt: Date) => this.db.user.update({ where: { id }, data: { passwordHash, oneTimeExpiresAt, mustChangePassword: true, failedAttempts: 0, lockedUntil: null }, select });
  setActive = (id: string, active: boolean) => this.db.user.update({ where: { id }, data: { active }, select });
  revokeSessions = (userId: string) => this.db.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}
