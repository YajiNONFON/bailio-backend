import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { SettingsService } from './settings.service.js';
import { SettingsDto } from './settings.dto.js';
export class SettingsController {
  private s: SettingsService;
  constructor(ctx: Ctx) { this.s = new SettingsService(ctx); }
  get = async (_req: Request, res: Response) => { res.json({ settings: await this.s.get() }); };
  update = async (req: Request, res: Response) => { res.json({ settings: await this.s.update(actorOf(req), parse(SettingsDto, req.body), req) }); };
}
