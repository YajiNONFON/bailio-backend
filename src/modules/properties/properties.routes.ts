import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { PropertiesController } from './properties.controller.js';

export function createPropertiesModule(ctx: Ctx) {
  const c = new PropertiesController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', c.list); r.post('/', requireRole('OWNER'), c.create); r.get('/:id', c.get); r.patch('/:id', requireRole('OWNER'), c.update);
  return r;
}
