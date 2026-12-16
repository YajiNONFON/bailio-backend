import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import { notFound } from '../../shared/errors.js';
import { assertManager, assertProperty } from '../../shared/policy.js';
import { audit, notify } from '../../shared/audit.js';
import { AnnouncementsRepository } from './announcements.repository.js';
import type { AnnouncementView } from './announcements.types.js';
import type { CreateAnnouncementDto } from './announcements.dto.js';

type Row = Awaited<ReturnType<AnnouncementsRepository['create']>>;
const view = (r: Row): AnnouncementView => ({ id: r.id, propertyId: r.propertyId, propertyName: r.property.name, title: r.title, text: r.text, createdAt: r.createdAt });
export class AnnouncementsService {
  private repo: AnnouncementsRepository;
  constructor(private ctx: Ctx) { this.repo = new AnnouncementsRepository(ctx.db); }
  async list(a: Actor) {
    const where = a.role === 'TENANT' ? { property: { units: { some: { leases: { some: { tenantId: a.id, status: { not: 'CLOSED' as const } } } } } } } : { propertyId: { in: a.propertyIds ?? undefined } };
    return (await this.repo.list(a.propertyIds === null ? {} : where)).map(view);
  }
  async create(a: Actor, d: z.infer<typeof CreateAnnouncementDto>, req: Parameters<typeof audit>[1]) {
    assertManager(a); if (!(await this.repo.property(d.propertyId))) throw notFound('Maison introuvable'); assertProperty(a, d.propertyId);
    const r = await this.repo.create(d.propertyId, a.id, d.title, d.text);
    await audit(this.ctx, req, { action: 'announcement_created', entity: 'Announcement', entityId: r.id });
    await notify(this.ctx, await this.repo.tenantsOf(d.propertyId), { type: 'announcement', title: d.title, body: d.text.slice(0, 120), link: '/mon-espace' });
    return view(r);
  }
}
