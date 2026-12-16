import type { z } from 'zod';
import type { Actor, Ctx } from '../../shared/context.js';
import { conflict, notFound } from '../../shared/errors.js';
import { assertOwner } from '../../shared/policy.js';
import { audit } from '../../shared/audit.js';
import { ExpensesRepository } from './expenses.repository.js';
import type { ExpenseView } from './expenses.types.js';
import type { CreateExpenseDto, ListExpensesQuery } from './expenses.dto.js';

type Row = NonNullable<Awaited<ReturnType<ExpensesRepository['byId']>>>;
const view = (e: Row): ExpenseView => ({ id: e.id, propertyId: e.propertyId, propertyName: e.property.name, unitId: e.unitId, category: e.category, description: e.description, amount: e.amount, spentOn: e.spentOn, proofUrl: e.proofUrl, status: e.status, cancelReason: e.cancelReason });
/** Registre des dépenses : réservé au propriétaire (v1). Une dépense erronée est annulée avec motif, jamais supprimée. */
export class ExpensesService {
  private repo: ExpensesRepository;
  constructor(private ctx: Ctx) { this.repo = new ExpensesRepository(ctx.db); }
  async list(a: Actor, q: z.infer<typeof ListExpensesQuery>) { assertOwner(a); return (await this.repo.list({ ...(q.propertyId ? { propertyId: q.propertyId } : {}), ...(q.status ? { status: q.status } : {}) })).map(view); }
  async create(a: Actor, d: z.infer<typeof CreateExpenseDto>, req: Parameters<typeof audit>[1]) {
    assertOwner(a); if (!(await this.repo.property(d.propertyId))) throw notFound('Maison introuvable');
    if (d.unitId && !(await this.repo.unitInProperty(d.unitId, d.propertyId))) throw notFound('Unité introuvable dans cette maison');
    const e = await this.repo.create({ ...d, createdById: a.id });
    await audit(this.ctx, req, { action: 'expense_created', entity: 'Expense', entityId: e.id, meta: { montant: d.amount } });
    return view(e);
  }
  async cancel(a: Actor, id: string, reason: string, req: Parameters<typeof audit>[1]) {
    assertOwner(a); const e = await this.repo.byId(id); if (!e) throw notFound();
    if (e.status === 'CANCELLED') throw conflict('Dépense déjà annulée', 'INVALID_STATE');
    const r = await this.repo.cancel(id, reason); await audit(this.ctx, req, { action: 'expense_cancelled', entity: 'Expense', entityId: id });
    return view(r);
  }
}
