import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, limiter, requireRole } from '../../shared/security.js';
import { ReportsController } from './reports.controller.js';
export function createReportsModule(ctx: Ctx) {
  const c = new ReportsController(ctx), r = Router();
  r.use(authenticate(ctx), limiter(ctx, 60_000, 60));
  r.get('/tenant-ledger', c.tenantLedger); r.get('/property-monthly', requireRole('OWNER', 'AGENCY'), c.propertyMonthly); r.get('/summary', requireRole('OWNER', 'AGENCY'), c.summary);
  return r;
}
