import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { UnitsController } from './units.controller.js';

export function createUnitsModule(ctx: Ctx) {
  const c = new UnitsController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', c.list); r.post('/', requireRole('OWNER'), c.create); r.post('/bulk', requireRole('OWNER'), c.bulkCreate); r.patch('/bulk', requireRole('OWNER'), c.bulkUpdate); r.get('/:id', c.get); r.patch('/:id', requireRole('OWNER'), c.update);
  return r;
}
