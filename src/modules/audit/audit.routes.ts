import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, requireRole } from '../../shared/security.js';
import { AuditController } from './audit.controller.js';
export function createAuditModule(ctx: Ctx) { const c = new AuditController(ctx), r = Router(); r.use(authenticate(ctx), requireRole('OWNER')); r.get('/', c.list); return r; }
