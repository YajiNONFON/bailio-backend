import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { PaymentsController } from './payments.controller.js';

export function createPaymentsModule(ctx: Ctx) {
  const c = new PaymentsController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', c.list); r.post('/', c.create);
  r.get('/reports', c.reports); r.post('/reports', requireRole('TENANT'), c.createReport); r.post('/reports/:id/resolve', requireRole('OWNER', 'AGENCY'), c.resolveReport);
  r.get('/:id', c.get); r.post('/:id/confirm', requireRole('OWNER', 'AGENCY'), c.confirm); r.post('/:id/reject', requireRole('OWNER', 'AGENCY'), c.reject); r.post('/:id/reverse', requireRole('OWNER'), c.reverse);
  return r;
}
