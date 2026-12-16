import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, limiter } from '../../shared/security.js';
import { UploadsController } from './uploads.controller.js';
export function createUploadsModule(ctx: Ctx) { const c = new UploadsController(ctx), r = Router(); r.use(authenticate(ctx)); r.post('/sign', limiter(ctx, 60_000, 30), c.sign); return r; }
