import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { SettingsController } from './settings.controller.js';
export function createSettingsModule(ctx: Ctx) { const c = new SettingsController(ctx), r = Router(); r.use(authenticate(ctx)); r.get('/', c.get); r.put('/', requireRole('OWNER'), c.update); return r; }
