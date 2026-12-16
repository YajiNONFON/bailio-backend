import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { ExpensesService } from './expenses.service.js';
import { CancelExpenseDto, CreateExpenseDto, ListExpensesQuery } from './expenses.dto.js';
export class ExpensesController {
  private s: ExpensesService;
  constructor(ctx: Ctx) { this.s = new ExpensesService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ expenses: await this.s.list(actorOf(req), parse(ListExpensesQuery, req.query)) }); };
  create = async (req: Request, res: Response) => { res.status(201).json({ expense: await this.s.create(actorOf(req), parse(CreateExpenseDto, req.body), req) }); };
  cancel = async (req: Request, res: Response) => { res.json({ expense: await this.s.cancel(actorOf(req), String(req.params.id), parse(CancelExpenseDto, req.body).reason, req) }); };
}
