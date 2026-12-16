import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { UsersController } from './users.controller.js';

export function createUsersModule(ctx: Ctx) {
  const c = new UsersController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', requireRole('OWNER', 'AGENCY'), c.list);
  r.post('/', requireRole('OWNER'), c.create);
  r.post('/:id/reset-password', requireRole('OWNER'), c.reset);
  r.patch('/:id/active', requireRole('OWNER'), c.active);
  return r;
}
