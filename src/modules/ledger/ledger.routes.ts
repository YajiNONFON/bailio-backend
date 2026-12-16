import { Router } from 'express';
import type { Ctx } from '../../shared/context.js';
import { authenticate } from '../../shared/security.js';
import { LedgerController } from './ledger.controller.js';

export function createLedgerModule(ctx: Ctx) {
  const c = new LedgerController(ctx), r = Router();
  r.use(authenticate(ctx));
  r.get('/:leaseId', c.get);
  return r;
}
