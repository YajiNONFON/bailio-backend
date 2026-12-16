import type { Actor, Ctx } from '../../shared/context.js';
import { conflict, notFound, unprocessable } from '../../shared/errors.js';
import { assertOwner, assertProperty } from '../../shared/policy.js';
import { audit } from '../../shared/audit.js';
import { UnitsRepository } from './units.repository.js';
import type { UnitView } from './units.types.js';
import type { z } from 'zod';
import type { BulkCreateDto, BulkUpdateDto, CreateUnitDto, UpdateUnitDto } from './units.dto.js';

type Row = NonNullable<Awaited<ReturnType<UnitsRepository['byId']>>>;
export const unitView = (u: Row): UnitView => ({ id: u.id, propertyId: u.propertyId, number: u.number, type: u.type, floor: u.floor, area: u.area, rent: u.rent, advanceMonths: u.advanceMonths, deposit: u.deposit, status: u.status, fees: u.fees.map((f) => ({ label: f.label, amount: f.amount })), tenantName: u.leases[0]?.tenant.name ?? null });
export class UnitsService {
  private repo: UnitsRepository;
  constructor(private ctx: Ctx) { this.repo = new UnitsRepository(ctx.db); }
  async list(a: Actor, propertyId: string) { assertProperty(a, propertyId); return (await this.repo.list(propertyId)).map(unitView); }
  async get(a: Actor, id: string) { const u = await this.repo.byId(id); if (!u) throw notFound(); if (a.role === 'TENANT') { const mine = await this.ctx.db.lease.findFirst({ where: { unitId: id, tenantId: a.id } }); if (!mine) throw notFound(); } else assertProperty(a, u.propertyId); return unitView(u); }
  private async insert(d: { propertyId: string; number: string; type: string; floor: number; area: number; rent: number; advanceMonths: number; deposit: number; fees: { label: string; amount: number }[] }) {
    const { fees, ...rest } = d; const u = await this.repo.create({ ...rest, fees: { create: fees } }); return u;
  }
  async create(a: Actor, d: z.infer<typeof CreateUnitDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a); if (!(await this.repo.property(d.propertyId))) throw notFound('Maison introuvable');
    if ((await this.repo.existingNumbers(d.propertyId, [d.number])).length) throw conflict('Ce numéro d’unité existe déjà dans cette maison', 'UNIT_NUMBER_TAKEN');
    const u = await this.insert(d); await audit(this.ctx, req, { action: 'unit_created', entity: 'Unit', entityId: u.id });
    return unitView(u);
  }
  /** Création en lot : mêmes caractéristiques pour N unités numérotées (préfixe + numéro de départ). */
  async bulkCreate(a: Actor, d: z.infer<typeof BulkCreateDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a); if (!(await this.repo.property(d.propertyId))) throw notFound('Maison introuvable');
    const numbers = Array.from({ length: d.count }, (_, i) => `${d.prefix}${d.startAt + i}`);
    const clash = await this.repo.existingNumbers(d.propertyId, numbers);
    if (clash.length) throw conflict(`Numéros déjà utilisés : ${clash.join(', ')}`, 'UNIT_NUMBER_TAKEN');
    const { count: _c, prefix: _p, startAt: _s, ...common } = d;
    const created = await this.ctx.db.$transaction(async (tx) => { const r = new UnitsRepository(tx); const out = []; for (const number of numbers) { const { fees, ...rest } = common; out.push(await r.create({ ...rest, number, fees: { create: fees } })); } return out; });
    await audit(this.ctx, req, { action: 'units_bulk_created', entity: 'Property', entityId: d.propertyId, meta: { count: d.count } });
    return created.map(unitView);
  }
  private async applyPatch(repo: UnitsRepository, id: string, p: z.infer<typeof UpdateUnitDto>) {
    const { fees, status, ...rest } = p;
    if (status) {
      const cur = await repo.byId(id);
      if (cur && cur.status !== 'LIBRE' && cur.status !== 'EN_TRAVAUX') throw unprocessable('Le statut d’une unité occupée est géré par son contrat', 'UNIT_OCCUPIED');
    }
    if (fees) await repo.replaceFees(id, fees);
    return repo.update(id, { ...rest, ...(status ? { status } : {}) });
  }
  async update(a: Actor, id: string, p: z.infer<typeof UpdateUnitDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a); if (!(await this.repo.byId(id))) throw notFound();
    const u = await this.ctx.db.$transaction((tx) => this.applyPatch(new UnitsRepository(tx), id, p));
    await audit(this.ctx, req, { action: 'unit_updated', entity: 'Unit', entityId: id, meta: { champs: Object.keys(p) } });
    return unitView((await this.repo.byId(u.id))!);
  }
  /** Modification en lot : toutes les unités ou aucune (transaction). */
  async bulkUpdate(a: Actor, d: z.infer<typeof BulkUpdateDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a);
    const found = await this.repo.many(d.ids); if (found.length !== new Set(d.ids).size) throw notFound('Une ou plusieurs unités sont introuvables');
    await this.ctx.db.$transaction(async (tx) => { const r = new UnitsRepository(tx); for (const id of new Set(d.ids)) await this.applyPatch(r, id, d.patch); });
    await audit(this.ctx, req, { action: 'units_bulk_updated', entity: 'Unit', meta: { count: d.ids.length, champs: Object.keys(d.patch) } });
    return (await Promise.all([...new Set(d.ids)].map((id) => this.repo.byId(id)))).map((u) => unitView(u!));
  }
}
