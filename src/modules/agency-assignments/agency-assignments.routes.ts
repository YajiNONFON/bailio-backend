import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { AssignmentsController } from './agency-assignments.controller.js';

export function createAssignmentsModule(ctx: Ctx) {
  const c = new AssignmentsController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/', requireRole('OWNER', 'AGENCY'), c.list); r.post('/', requireRole('OWNER'), c.assign); r.post('/:id/end', requireRole('OWNER'), c.end);
  return r;
}
