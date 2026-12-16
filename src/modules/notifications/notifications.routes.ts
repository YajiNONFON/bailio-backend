import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate } from '../../shared/security.js';
import { NotificationsController } from './notifications.controller.js';
export function createNotificationsModule(ctx: Ctx) { const c = new NotificationsController(ctx), r = Router(); r.use(authenticate(ctx)); r.get('/', c.list); r.post('/read-all', c.readAll); r.post('/:id/read', c.read); return r; }
