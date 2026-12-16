import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import { notFound } from '../../shared/errors.js';
import { assertManager, canManageProperty, unitScope } from '../../shared/policy.js';
import { audit, notify } from '../../shared/audit.js';
import { IncidentsRepository } from './incidents.repository.js';
import type { CommentView, IncidentView } from './incidents.types.js';
import type { CreateIncidentDto, ListIncidentsQuery } from './incidents.dto.js';

type Req = Parameters<typeof audit>[1];
type Row = NonNullable<Awaited<ReturnType<IncidentsRepository['byId']>>>;
export class IncidentsService {
  private repo: IncidentsRepository;
  constructor(private ctx: Ctx) { this.repo = new IncidentsRepository(ctx.db); }
  private async views(rows: Row[]): Promise<IncidentView[]> {
    const m = new Map((await this.repo.users(rows.map((r) => r.tenantId).filter((x): x is string => !!x))).map((u) => [u.id, u]));
    return rows.map((r) => ({ id: r.id, unit: { id: r.unitId, label: `${r.unit.property.name} · ${r.unit.number}`, propertyId: r.unit.propertyId }, tenant: r.tenantId ? { id: r.tenantId, name: m.get(r.tenantId)?.name ?? '—' } : null, category: r.category, description: r.description, urgency: r.urgency, status: r.status, createdAt: r.createdAt, commentCount: r._count.comments }));
  }
  private async load(a: Actor, id: string) {
    const i = await this.repo.byId(id); if (!i) throw notFound();
    if (a.role === 'TENANT' ? i.tenantId !== a.id : !canManageProperty(a, i.unit.propertyId)) throw notFound();
    return i;
  }
  list(a: Actor, q: z.infer<typeof ListIncidentsQuery>) {
    return this.repo.list({ ...(a.role === 'TENANT' ? { tenantId: a.id } : { unit: unitScope(a) }), ...(q.status ? { status: q.status } : {}), ...(q.unitId ? { unitId: q.unitId } : {}) }).then((r) => this.views(r));
  }
  async get(a: Actor, id: string) {
    const i = await this.load(a, id), cs = await this.repo.comments(id);
    const m = new Map((await this.repo.users(cs.map((c) => c.authorId))).map((u) => [u.id, u]));
    const comments: CommentView[] = cs.map((c) => ({ id: c.id, author: { id: c.authorId, name: m.get(c.authorId)?.name ?? '—', role: m.get(c.authorId)?.role ?? '' }, text: c.text, createdAt: c.createdAt }));
    return { incident: (await this.views([i]))[0], comments };
  }
  async create(a: Actor, d: z.infer<typeof CreateIncidentDto>, req: Req) {
    const unit = await this.repo.unit(d.unitId); if (!unit) throw notFound('Unité introuvable');
    let tenantId: string | null;
    if (a.role === 'TENANT') { if (!(await this.repo.tenantLease(d.unitId, a.id))) throw notFound('Unité introuvable'); tenantId = a.id; }
    else { if (!canManageProperty(a, unit.propertyId)) throw notFound('Unité introuvable'); tenantId = (await this.repo.openLease(d.unitId))?.tenantId ?? null; }
    const i = await this.repo.create({ unitId: d.unitId, tenantId, reportedById: a.id, category: d.category, description: d.description, urgency: d.urgency });
    await audit(this.ctx, req, { action: 'incident_created', entity: 'Incident', entityId: i.id });
    const m = await this.repo.managers(unit.propertyId);
    await notify(this.ctx, a.role === 'TENANT' ? [...m.owners, ...m.agencies] : tenantId ? [tenantId] : [], { type: 'incident', title: 'Nouvel incident', body: `${d.category} : ${d.description.slice(0, 80)}`, link: `/incidents/${i.id}` });
    return (await this.views([i]))[0];
  }
  /** Commentaires en ajout seul (verrouillés en base) : ils servent de preuve à la sortie du locataire. */
  async comment(a: Actor, id: string, text: string, req: Req) {
    const i = await this.load(a, id); const c = await this.repo.addComment(id, a.id, text);
    await audit(this.ctx, req, { action: 'incident_commented', entity: 'Incident', entityId: id });
    const m = await this.repo.managers(i.unit.propertyId);
    await notify(this.ctx, (a.role === 'TENANT' ? [...m.owners, ...m.agencies] : i.tenantId ? [i.tenantId] : []).filter((x) => x !== a.id), { type: 'incident', title: 'Nouveau commentaire', body: text.slice(0, 80), link: `/incidents/${id}` });
    return { id: c.id, createdAt: c.createdAt };
  }
  async setStatus(a: Actor, id: string, status: 'SIGNALE' | 'PRIS_EN_COMPTE' | 'EN_COURS' | 'RESOLU', req: Req) {
    assertManager(a); const i = await this.load(a, id); const u = await this.repo.setStatus(id, status);
    await audit(this.ctx, req, { action: 'incident_status', entity: 'Incident', entityId: id, meta: { status } });
    if (i.tenantId) await notify(this.ctx, [i.tenantId], { type: 'incident', title: 'Incident mis à jour', body: `Statut : ${status}`, link: `/mon-espace/incidents/${id}` });
    return (await this.views([u]))[0];
  }
}
