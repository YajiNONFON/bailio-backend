import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { ExpensesController } from './expenses.controller.js';
export function createExpensesModule(ctx: Ctx) { const c = new ExpensesController(ctx), r = Router(); r.use(authenticate(ctx), requireRole('OWNER')); r.get('/', c.list); r.post('/', c.create); r.post('/:id/cancel', c.cancel); return r; }
