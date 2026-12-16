import type { Ctx } from '../../shared/context.js';
import { DUMMY_HASH, backupCodes, hashPassword, randomToken, sha256, verifyPassword } from '../../shared/crypto.js';
import { badRequest, unauthorized } from '../../shared/errors.js';
import { signAccess } from '../../shared/security.js';
import { audit } from '../../shared/audit.js';
import { afterFailure, isLocked } from './domain/lockout.js';
import { checkNewPassword } from './domain/password.js';
import { AuthRepository } from './auth.repository.js';
import type { LoginResult, PublicUser, SessionMeta, Tokens } from './auth.types.js';

const GENERIC = 'Identifiant ou mot de passe incorrect';
export class AuthService {
  private repo: AuthRepository;
  constructor(private ctx: Ctx) { this.repo = new AuthRepository(ctx.db); }
  private pub = (u: { id: string; role: PublicUser['role']; name: string; identifier: string; mustChangePassword: boolean }): PublicUser => ({ id: u.id, role: u.role, name: u.name, identifier: u.identifier, mustChangePassword: u.mustChangePassword });

  private async issue(u: { id: string; role: PublicUser['role'] }, meta: SessionMeta, familyId = randomToken(12)): Promise<Tokens & { sessionId: string }> {
    const refresh = randomToken(48);
    const s = await this.repo.createSession({ userId: u.id, tokenHash: sha256(refresh), familyId, expiresAt: new Date(this.ctx.now().getTime() + this.ctx.config.REFRESH_TTL_DAYS * 86_400_000), ip: meta.ip, userAgent: meta.userAgent?.slice(0, 200) });
    return { access: await signAccess(this.ctx, u.id, u.role), refresh, csrf: randomToken(24), sessionId: s.id };
  }

  async login(identifier: string, password: string, meta: SessionMeta): Promise<LoginResult> {
    const now = this.ctx.now(), u = await this.repo.userByIdentifier(identifier);
    if (!u || !u.active) { await verifyPassword(DUMMY_HASH, password); await audit(this.ctx, null, { action: 'login', result: 'ECHEC', meta: { reason: 'inconnu', ip: meta.ip } }); throw unauthorized(GENERIC); }
    if (isLocked(u.lockedUntil, now)) { await audit(this.ctx, null, { actorId: u.id, action: 'login', result: 'ECHEC', meta: { reason: 'verrouillé' } }); throw unauthorized(GENERIC); }
    const ok = await verifyPassword(u.passwordHash, password);
    const expired = u.mustChangePassword && u.oneTimeExpiresAt && u.oneTimeExpiresAt < now;
    if (!ok || expired) {
      const s = afterFailure(u.failedAttempts, this.ctx.config.LOCKOUT_THRESHOLD, this.ctx.config.LOCKOUT_MINUTES, now);
      await this.repo.updateUser(u.id, s);
      await audit(this.ctx, null, { actorId: u.id, action: 'login', result: 'ECHEC', meta: { reason: expired ? 'mot de passe temporaire expiré' : 'mot de passe', verrouillé: !!s.lockedUntil } });
      throw unauthorized(GENERIC);
    }
    await this.repo.updateUser(u.id, { failedAttempts: 0, lockedUntil: null, lastLoginAt: now });
    const { sessionId: _s, ...tokens } = await this.issue(u, meta);
    await audit(this.ctx, null, { actorId: u.id, action: 'login', entity: 'User', entityId: u.id });
    return { user: this.pub(u), tokens };
  }

  /** Rotation du jeton de rafraîchissement. Un jeton déjà utilisé = vol probable : toute la famille est révoquée. */
  async refresh(raw: string | undefined, meta: SessionMeta): Promise<LoginResult> {
    if (!raw) throw unauthorized();
    const s = await this.repo.sessionByHash(sha256(raw));
    if (!s) throw unauthorized();
    if (s.revokedAt) { await this.repo.revokeFamily(s.familyId); await audit(this.ctx, null, { actorId: s.userId, action: 'refresh_reuse_detected', entity: 'RefreshSession', entityId: s.id, result: 'ECHEC' }); throw unauthorized(); }
    const u = await this.repo.userById(s.userId);
    if (s.expiresAt < this.ctx.now() || !u || !u.active) { await this.repo.revokeFamily(s.familyId); throw unauthorized(); }
    const { sessionId, ...tokens } = await this.issue(u, meta, s.familyId);
    await this.repo.revokeSession(s.id, sessionId);
    return { user: this.pub(u), tokens };
  }
  async logout(raw: string | undefined) { const s = raw ? await this.repo.sessionByHash(sha256(raw)) : null; if (s) await this.repo.revokeFamily(s.familyId); }
  async me(id: string) { const u = await this.repo.userById(id); if (!u) throw unauthorized(); return this.pub(u); }

  async changePassword(userId: string, current: string, next: string, meta: SessionMeta): Promise<LoginResult> {
    const u = await this.repo.userById(userId);
    if (!u || !(await verifyPassword(u.passwordHash, current))) { await audit(this.ctx, null, { actorId: userId, action: 'change_password', result: 'ECHEC' }); throw unauthorized('Mot de passe actuel incorrect'); }
    const err = checkNewPassword(next, u.identifier, current); if (err) throw badRequest(err);
    const up = await this.repo.updateUser(u.id, { passwordHash: await hashPassword(next), mustChangePassword: false, oneTimeExpiresAt: null, failedAttempts: 0, lockedUntil: null });
    await this.repo.revokeAll(u.id);
    const { sessionId: _s, ...tokens } = await this.issue(up, meta);
    await audit(this.ctx, null, { actorId: u.id, action: 'change_password', entity: 'User', entityId: u.id });
    if (up.email) await this.ctx.mail.send(up.email, 'Votre mot de passe a été modifié', 'Votre mot de passe vient d’être modifié. Si ce n’est pas vous, utilisez immédiatement « mot de passe oublié ».');
    return { user: this.pub(up), tokens };
  }

  /** Répond toujours de la même façon, que l'adresse existe ou non. */
  async forgot(email: string) {
    const u = await this.repo.ownerByEmail(email);
    if (u?.email) {
      const token = randomToken(32);
      await this.repo.createResetToken(u.id, sha256(token), new Date(this.ctx.now().getTime() + this.ctx.config.RESET_TOKEN_MINUTES * 60_000));
      await this.ctx.mail.send(u.email, 'Réinitialisation de votre mot de passe', `Ouvrez ce lien (valable ${this.ctx.config.RESET_TOKEN_MINUTES} minutes, usage unique) :\n${this.ctx.config.APP_URL}/reinitialiser?token=${token}`);
      await audit(this.ctx, null, { actorId: u.id, action: 'forgot_password' });
    }
  }
  async reset(token: string, next: string) {
    const t = await this.repo.resetTokenByHash(sha256(token));
    if (!t || t.usedAt || t.expiresAt < this.ctx.now()) throw badRequest('Lien invalide ou expiré');
    const u = await this.repo.userById(t.userId); if (!u) throw badRequest('Lien invalide ou expiré');
    const err = checkNewPassword(next, u.identifier); if (err) throw badRequest(err);
    await this.repo.useResetToken(t.id);
    await this.repo.updateUser(u.id, { passwordHash: await hashPassword(next), failedAttempts: 0, lockedUntil: null, mustChangePassword: false, oneTimeExpiresAt: null });
    await this.repo.revokeAll(u.id);
    await audit(this.ctx, null, { actorId: u.id, action: 'reset_password', entity: 'User', entityId: u.id });
    if (u.email) await this.ctx.mail.send(u.email, 'Votre mot de passe a été réinitialisé', 'Votre mot de passe vient d’être réinitialisé. Vos autres appareils ont été déconnectés.');
  }
  async recover(identifier: string, code: string, next: string) {
    const u = await this.repo.userByIdentifier(identifier);
    const codes = u && u.role === 'OWNER' ? await this.repo.unusedCodes(u.id) : [];
    const hit = codes.find((c) => c.codeHash === sha256(code));
    if (!u || !hit) { await verifyPassword(DUMMY_HASH, code); await audit(this.ctx, null, { actorId: u?.id, action: 'recover', result: 'ECHEC' }); throw badRequest('Identifiant ou code de secours invalide'); }
    const err = checkNewPassword(next, u.identifier); if (err) throw badRequest(err);
    await this.repo.useCode(hit.id);
    await this.repo.updateUser(u.id, { passwordHash: await hashPassword(next), failedAttempts: 0, lockedUntil: null });
    await this.repo.revokeAll(u.id);
    await audit(this.ctx, null, { actorId: u.id, action: 'recover_with_code', entity: 'User', entityId: u.id });
  }
  async regenerateBackupCodes(userId: string, password: string) {
    const u = await this.repo.userById(userId);
    if (!u || !(await verifyPassword(u.passwordHash, password))) throw unauthorized('Mot de passe incorrect');
    const codes = backupCodes(); await this.repo.replaceCodes(u.id, codes.map(sha256));
    await audit(this.ctx, null, { actorId: u.id, action: 'backup_codes_regenerated' });
    return codes;
  }
}
