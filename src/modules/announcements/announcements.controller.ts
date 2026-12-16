import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { AnnouncementsService } from './announcements.service.js';
import { CreateAnnouncementDto } from './announcements.dto.js';
export class AnnouncementsController {
  private s: AnnouncementsService;
  constructor(ctx: Ctx) { this.s = new AnnouncementsService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ announcements: await this.s.list(actorOf(req)) }); };
  create = async (req: Request, res: Response) => { res.status(201).json({ announcement: await this.s.create(actorOf(req), parse(CreateAnnouncementDto, req.body), req) }); };
}
