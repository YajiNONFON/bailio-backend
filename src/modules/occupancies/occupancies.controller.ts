import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { OccupanciesService } from './occupancies.service.js';
import { OccupancyQuery } from './occupancies.dto.js';
export class OccupanciesController {
  private s: OccupanciesService;
  constructor(ctx: Ctx) { this.s = new OccupanciesService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ occupancies: await this.s.list(actorOf(req), parse(OccupancyQuery, req.query).unitId) }); };
}
