import type { Actor, Ctx } from '../../shared/context.js';
import { assertOwner } from '../../shared/policy.js';
import { AuditRepository } from './audit.repository.js';
import type { AuditView } from './audit.types.js';
/** Journal d'activité : lecture seule, réservé au propriétaire. Les adresses IP y figurent, jamais les secrets. */
export class AuditService {
  private repo: AuditRepository;
  constructor(ctx: Ctx) { this.repo = new AuditRepository(ctx.db); }
  async list(a: Actor, q: { limit: number; before?: string; result?: string }): Promise<AuditView[]> {
    assertOwner(a);
    const rows = await this.repo.list(q.limit, q.before ? new Date(q.before) : undefined, q.result);
    const m = new Map((await this.repo.users(rows.map((r) => r.actorId).filter((x): x is string => !!x))).map((u) => [u.id, u]));
    return rows.map((r) => ({ id: r.id, createdAt: r.createdAt, actor: r.actorId ? { id: r.actorId, name: m.get(r.actorId)?.name ?? '—' } : null, action: r.action, entity: r.entity, entityId: r.entityId, result: r.result, ip: r.ip }));
  }
}
