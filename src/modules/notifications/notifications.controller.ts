import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { NotificationsService } from './notifications.service.js';
import { IdParam } from './notifications.dto.js';
export class NotificationsController {
  private s: NotificationsService;
  constructor(ctx: Ctx) { this.s = new NotificationsService(ctx); }
  list = async (req: Request, res: Response) => { res.json(await this.s.list(actorOf(req))); };
  read = async (req: Request, res: Response) => { await this.s.read(actorOf(req), parse(IdParam, req.params).id); res.status(204).end(); };
  readAll = async (req: Request, res: Response) => { await this.s.readAll(actorOf(req)); res.status(204).end(); };
}
