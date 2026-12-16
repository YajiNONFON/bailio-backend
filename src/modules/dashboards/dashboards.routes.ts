import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate } from '../../shared/security.js';
import { DashboardsController } from './dashboards.controller.js';
export function createDashboardsModule(ctx: Ctx) { const c = new DashboardsController(ctx), r = Router(); r.use(authenticate(ctx)); r.get('/', c.get); return r; }
