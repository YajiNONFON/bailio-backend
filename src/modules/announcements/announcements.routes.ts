import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { AnnouncementsController } from './announcements.controller.js';
export function createAnnouncementsModule(ctx: Ctx) { const c = new AnnouncementsController(ctx), r = Router(); r.use(authenticate(ctx)); r.get('/', c.list); r.post('/', requireRole('OWNER', 'AGENCY'), c.create); return r; }
