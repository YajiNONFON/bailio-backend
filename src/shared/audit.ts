import type { Request } from 'express';
import type { Ctx } from './context.js';

export interface AuditInput { actorId?: string | null; action: string; entity?: string; entityId?: string; result?: 'OK' | 'ECHEC'; meta?: Record<string, unknown> }
/** Journal d'audit (ajout seul). Une panne d'audit n'interrompt jamais l'opération métier. */
export async function audit(ctx: Ctx, req: Request | null, a: AuditInput) {
  try { await ctx.db.auditLog.create({ data: { actorId: a.actorId ?? req?.actor?.id ?? null, action: a.action, entity: a.entity, entityId: a.entityId, result: a.result ?? 'OK', ip: req?.ip, meta: (a.meta as object) ?? undefined } }); }
  catch (e) { ctx.log.error({ err: e }, 'audit indisponible'); }
}
export async function notify(ctx: Ctx, userIds: string[], n: { type: string; title: string; body: string; link?: string }) {
  const ids = [...new Set(userIds)];
  if (ids.length) await ctx.db.notification.createMany({ data: ids.map((userId) => ({ userId, ...n })) });
}
