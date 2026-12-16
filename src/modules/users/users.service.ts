import type { Actor, Ctx } from '../../shared/context.js';
import type { DbLike } from '../../shared/db.js';
import { hashPassword, oneTimePassword } from '../../shared/crypto.js';
import { conflict, notFound } from '../../shared/errors.js';
import { assertManager, assertOwner } from '../../shared/policy.js';
import { audit } from '../../shared/audit.js';
import { UsersRepository } from './users.repository.js';
import type { CreatedUser } from './users.types.js';
import type { Role } from '../../generated/enums.js';

export interface NewManaged { role: 'AGENCY' | 'TENANT'; name: string; identifier: string; phone?: string; email?: string }
export class UsersService {
  constructor(private ctx: Ctx) {}
  private repo = (db: DbLike = this.ctx.db) => new UsersRepository(db);
  private expiry = () => new Date(this.ctx.now().getTime() + this.ctx.config.ONE_TIME_PASSWORD_HOURS * 3_600_000);

  list(a: Actor, role?: 'AGENCY' | 'TENANT') {
    assertManager(a);
    if (a.role === 'OWNER') return this.repo().list(role as Role | undefined);
    return role === 'AGENCY' ? Promise.resolve([]) : this.repo().listTenantsOf(a.propertyIds ?? []);
  }
  /** Création d'un accès géré (agence ou locataire) avec mot de passe à usage unique, affiché une seule fois. */
  async createManaged(a: Actor, d: NewManaged, db: DbLike = this.ctx.db): Promise<CreatedUser> {
    if (await this.repo(db).byIdentifier(d.identifier)) throw conflict('Cet identifiant est déjà utilisé', 'IDENTIFIER_TAKEN');
    const pw = oneTimePassword(), expiresAt = this.expiry();
    const user = await this.repo(db).create({ ...d, passwordHash: await hashPassword(pw), oneTimeExpiresAt: expiresAt, createdById: a.id });
    return { user, oneTimePassword: pw, expiresAt };
  }
  async create(a: Actor, d: NewManaged, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const r = await this.createManaged(a, d);
    await audit(this.ctx, req, { action: 'user_created', entity: 'User', entityId: r.user.id, meta: { role: d.role } });
    return r;
  }
  async resetPassword(a: Actor, id: string, req: Parameters<typeof audit>[1]): Promise<CreatedUser> {
    assertOwner(a);
    const u = await this.repo().byId(id);
    if (!u || u.role === 'OWNER') throw notFound();
    const pw = oneTimePassword(), expiresAt = this.expiry();
    const user = await this.repo().setPassword(id, await hashPassword(pw), expiresAt);
    await this.repo().revokeSessions(id);
    await audit(this.ctx, req, { action: 'password_generated', entity: 'User', entityId: id });
    return { user, oneTimePassword: pw, expiresAt };
  }
  async setActive(a: Actor, id: string, active: boolean, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const u = await this.repo().byId(id);
    if (!u || u.role === 'OWNER') throw notFound();
    const user = await this.repo().setActive(id, active);
    if (!active) await this.repo().revokeSessions(id);
    await audit(this.ctx, req, { action: active ? 'user_activated' : 'user_deactivated', entity: 'User', entityId: id });
    return user;
  }
}
