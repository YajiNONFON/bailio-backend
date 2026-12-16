import type { Db } from '../../shared/db.js';

export class AuthRepository {
  constructor(private db: Db) {}
  userByIdentifier = (identifier: string) => this.db.user.findUnique({ where: { identifier } });
  userById = (id: string) => this.db.user.findUnique({ where: { id } });
  ownerByEmail = (email: string) => this.db.user.findFirst({ where: { email, role: 'OWNER', active: true } });
  updateUser = (id: string, data: Parameters<Db['user']['update']>[0]['data']) => this.db.user.update({ where: { id }, data });
  createSession = (data: { userId: string; tokenHash: string; familyId: string; expiresAt: Date; ip?: string; userAgent?: string }) => this.db.refreshSession.create({ data });
  sessionByHash = (tokenHash: string) => this.db.refreshSession.findUnique({ where: { tokenHash } });
  revokeSession = (id: string, replacedById?: string) => this.db.refreshSession.update({ where: { id }, data: { revokedAt: new Date(), replacedById } });
  revokeFamily = (familyId: string) => this.db.refreshSession.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  revokeAll = (userId: string) => this.db.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  createResetToken = (userId: string, tokenHash: string, expiresAt: Date) => this.db.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } });
  resetTokenByHash = (tokenHash: string) => this.db.passwordResetToken.findUnique({ where: { tokenHash } });
  useResetToken = (id: string) => this.db.passwordResetToken.update({ where: { id }, data: { usedAt: new Date() } });
  unusedCodes = (userId: string) => this.db.recoveryCode.findMany({ where: { userId, usedAt: null } });
  useCode = (id: string) => this.db.recoveryCode.update({ where: { id }, data: { usedAt: new Date() } });
  replaceCodes = (userId: string, hashes: string[]) => this.db.$transaction(async (tx) => { await tx.recoveryCode.deleteMany({ where: { userId } }); await tx.recoveryCode.createMany({ data: hashes.map((codeHash) => ({ userId, codeHash })) }); });
}
