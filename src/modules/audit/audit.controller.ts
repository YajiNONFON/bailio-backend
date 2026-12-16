import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { AuditService } from './audit.service.js';
import { AuditQuery } from './audit.dto.js';
export class AuditController {
  private s: AuditService;
  constructor(ctx: Ctx) { this.s = new AuditService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ entries: await this.s.list(actorOf(req), parse(AuditQuery, req.query)) }); };
}
