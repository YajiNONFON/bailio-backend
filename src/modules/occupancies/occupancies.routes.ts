import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { OccupanciesController } from './occupancies.controller.js';
export function createOccupanciesModule(ctx: Ctx) { const c = new OccupanciesController(ctx), r = Router(); r.use(authenticate(ctx), requireRole('OWNER', 'AGENCY')); r.get('/', c.list); return r; }
