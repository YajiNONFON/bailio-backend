import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { actorOf } from '../../shared/security.js';
import { DashboardsService } from './dashboards.service.js';
export class DashboardsController {
  private s: DashboardsService;
  constructor(ctx: Ctx) { this.s = new DashboardsService(ctx); }
  get = async (req: Request, res: Response) => { const a = actorOf(req); res.json(a.role === 'TENANT' ? { role: a.role, ...(await this.s.tenant(a)) } : { role: a.role, ...(await this.s.manager(a)) }); };
}
