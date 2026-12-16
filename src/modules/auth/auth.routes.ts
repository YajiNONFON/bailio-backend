import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate, limiter, requireRole } from '../../shared/security.js';
import { AuthController } from './auth.controller.js';

export function createAuthModule(ctx: Ctx) {
  const c = new AuthController(ctx), r = Router();
  const loginLimit = limiter(ctx, 60_000, 10), strict = limiter(ctx, 15 * 60_000, 10);
  r.get('/csrf', c.csrf);
  r.post('/login', loginLimit, c.login);
  r.post('/refresh', loginLimit, c.refresh);
  r.post('/logout', c.logout);
  r.get('/me', authenticate(ctx), c.me);
  r.post('/change-password', authenticate(ctx), strict, c.change);
  r.post('/forgot', strict, c.forgot);
  r.post('/reset', strict, c.reset);
  r.post('/recover', strict, c.recover);
  r.post('/backup-codes', authenticate(ctx), requireRole('OWNER'), strict, c.backup);
  return r;
}
