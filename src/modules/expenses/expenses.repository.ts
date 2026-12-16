import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
const include = { property: { select: { name: true } } };
export class ExpensesRepository {
  constructor(private db: DbLike) {}
  list = (where: Prisma.ExpenseWhereInput) => this.db.expense.findMany({ where, include, orderBy: { spentOn: 'desc' }, take: 500 });
  byId = (id: string) => this.db.expense.findUnique({ where: { id }, include });
  create = (data: Prisma.ExpenseUncheckedCreateInput) => this.db.expense.create({ data, include });
  cancel = (id: string, cancelReason: string) => this.db.expense.update({ where: { id }, data: { status: 'CANCELLED', cancelReason }, include });
  unitInProperty = (unitId: string, propertyId: string) => this.db.unit.findFirst({ where: { id: unitId, propertyId }, select: { id: true } });
  property = (id: string) => this.db.property.findUnique({ where: { id }, select: { id: true } });
}
