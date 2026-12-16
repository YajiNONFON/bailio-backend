import type { Actor, Ctx } from '../../shared/context.js';
import { notFound } from '../../shared/errors.js';
import { assertOwner, assertProperty, propertyScope } from '../../shared/policy.js';
import { audit } from '../../shared/audit.js';
import { PropertiesRepository } from './properties.repository.js';
import type { PropertyView } from './properties.types.js';
import type { z } from 'zod';
import type { CreatePropertyDto, UpdatePropertyDto } from './properties.dto.js';

type Row = NonNullable<Awaited<ReturnType<PropertiesRepository['byId']>>>;
const view = (p: Row): PropertyView => ({ id: p.id, name: p.name, kind: p.kind, address: p.address, city: p.city, photoUrl: p.photoUrl, floors: p.floors, builtYear: p.builtYear, dueDay: p.dueDay, advanceMonths: p.advanceMonths, toleranceDays: p.toleranceDays, unitCount: p.units.length, occupiedCount: p.units.filter((u) => u.status !== 'LIBRE' && u.status !== 'EN_TRAVAUX').length, agency: p.assignments[0] ? p.assignments[0].agency : null });
export class PropertiesService {
  private repo: PropertiesRepository;
  constructor(private ctx: Ctx) { this.repo = new PropertiesRepository(ctx.db); }
  async list(a: Actor) { if (a.role === 'TENANT') return []; return (await this.repo.list(propertyScope(a))).map(view); }
  async get(a: Actor, id: string) { if (a.role === 'TENANT') throw notFound(); assertProperty(a, id); const p = await this.repo.byId(id); if (!p) throw notFound(); return view(p); }
  async create(a: Actor, d: z.infer<typeof CreatePropertyDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const p = await this.repo.create(d); await audit(this.ctx, req, { action: 'property_created', entity: 'Property', entityId: p.id });
    return this.get(a, p.id);
  }
  async update(a: Actor, id: string, d: z.infer<typeof UpdatePropertyDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a); if (!(await this.repo.byId(id))) throw notFound();
    await this.repo.update(id, d); await audit(this.ctx, req, { action: 'property_updated', entity: 'Property', entityId: id, meta: { champs: Object.keys(d) } });
    return this.get(a, id);
  }
}
