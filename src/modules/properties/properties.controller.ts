import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { PropertiesService } from './properties.service.js';
import { CreatePropertyDto, UpdatePropertyDto } from './properties.dto.js';

export class PropertiesController {
  private s: PropertiesService;
  constructor(ctx: Ctx) { this.s = new PropertiesService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ properties: await this.s.list(actorOf(req)) }); };
  get = async (req: Request, res: Response) => { res.json({ property: await this.s.get(actorOf(req), String(req.params.id)) }); };
  create = async (req: Request, res: Response) => { res.status(201).json({ property: await this.s.create(actorOf(req), parse(CreatePropertyDto, req.body), req) }); };
  update = async (req: Request, res: Response) => { res.json({ property: await this.s.update(actorOf(req), String(req.params.id), parse(UpdatePropertyDto, req.body), req) }); };
}
