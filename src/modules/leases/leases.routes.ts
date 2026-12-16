import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { LeasesController } from './leases.controller.js';

export function createLeasesModule(ctx: Ctx) {
  const c = new LeasesController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', c.list); r.post('/', requireRole('OWNER', 'AGENCY'), c.create); r.get('/:id', c.get);
  r.post('/:id/notice', requireRole('OWNER', 'AGENCY'), c.notice); r.post('/:id/renew', requireRole('OWNER'), c.renew); r.post('/:id/rent-change', requireRole('OWNER'), c.rent);
  r.get('/:id/exit-preview', requireRole('OWNER', 'AGENCY'), c.preview); r.post('/:id/confirm-departure', requireRole('OWNER'), c.depart);
  return r;
}
