import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { UploadsService } from './uploads.service.js';
import { SignDto } from './uploads.dto.js';
export class UploadsController {
  private s: UploadsService;
  constructor(ctx: Ctx) { this.s = new UploadsService(ctx); }
  sign = (req: Request, res: Response) => { res.json(this.s.sign(actorOf(req), parse(SignDto, req.body).folder)); };
}
