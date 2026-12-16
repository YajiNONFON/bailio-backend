import type { Actor, Ctx } from '../../shared/context.js';
import { conflict, notFound } from '../../shared/errors.js';
import { assertOwner, assertProperty } from '../../shared/policy.js';
import { audit, notify } from '../../shared/audit.js';
import { AssignmentsRepository } from './agency-assignments.repository.js';
import type { AssignmentView } from './agency-assignments.types.js';

type Row = NonNullable<Awaited<ReturnType<AssignmentsRepository['byId']>>> & { agency?: { name: string } };
const view = (r: Row & { agency: { name: string } }): AssignmentView => ({ id: r.id, propertyId: r.propertyId, agencyId: r.agencyId, agencyName: r.agency.name, status: r.status, startedOn: r.startedOn, endedOn: r.endedOn });
export class AssignmentsService {
  private repo: AssignmentsRepository;
  constructor(private ctx: Ctx) { this.repo = new AssignmentsRepository(ctx.db); }
  async list(a: Actor, propertyId: string) { assertProperty(a, propertyId); return (await this.repo.list(propertyId)).map(view); }
  /** Affecter une agence = début d'une période de gestion. Une seule agence active par maison. */
  async assign(a: Actor, propertyId: string, agencyId: string, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const p = await this.repo.propertyExists(propertyId); if (!p) throw notFound();
    if (!(await this.repo.agency(agencyId))) throw notFound('Agence introuvable');
    if (await this.repo.active(propertyId)) throw conflict('Cette maison a déjà une agence active : retirez-la d’abord', 'ALREADY_ASSIGNED');
    const r = await this.repo.create(propertyId, agencyId, a.id);
    await audit(this.ctx, req, { action: 'agency_assigned', entity: 'Property', entityId: propertyId, meta: { agencyId } });
    await notify(this.ctx, [agencyId], { type: 'assignment', title: 'Nouvelle maison affectée', body: `La maison « ${p.name} » vous a été affectée.`, link: `/maisons/${propertyId}` });
    return view(r);
  }
  /** Retrait d'accès : effet immédiat (les permissions sont relues à chaque requête), historique conservé. */
  async end(a: Actor, id: string, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const cur = await this.repo.byId(id); if (!cur) throw notFound();
    if (cur.status === 'ENDED') throw conflict('Cette affectation est déjà terminée', 'ALREADY_ENDED');
    const r = await this.repo.end(id, a.id);
    await audit(this.ctx, req, { action: 'agency_removed', entity: 'Property', entityId: cur.propertyId, meta: { agencyId: cur.agencyId } });
    await notify(this.ctx, [cur.agencyId], { type: 'assignment', title: 'Accès retiré', body: 'Votre accès à une maison a été retiré par le propriétaire.' });
    return view(r);
  }
}
