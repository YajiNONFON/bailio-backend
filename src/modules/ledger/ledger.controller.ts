import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { LedgerService } from './ledger.service.js';
import { LeaseParam } from './ledger.dto.js';

export class LedgerController {
  s: LedgerService;
  constructor(ctx: Ctx) { this.s = new LedgerService(ctx); }
  get = async (req: Request, res: Response) => { res.json(await this.s.forActor(actorOf(req), parse(LeaseParam, req.params).leaseId)); };
}
