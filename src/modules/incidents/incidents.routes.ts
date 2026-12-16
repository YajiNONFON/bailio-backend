import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { IncidentsController } from './incidents.controller.js';
export function createIncidentsModule(ctx: Ctx) { const c = new IncidentsController(ctx), r = Router(); r.use(authenticate(ctx)); r.get('/', c.list); r.post('/', c.create); r.get('/:id', c.get); r.post('/:id/comments', c.comment); r.patch('/:id/status', requireRole('OWNER', 'AGENCY'), c.status); return r; }
