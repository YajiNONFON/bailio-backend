import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { UnitsService } from './units.service.js';
import { BulkCreateDto, BulkUpdateDto, CreateUnitDto, ListUnitsQuery, UpdateUnitDto } from './units.dto.js';

export class UnitsController {
  private s: UnitsService;
  constructor(ctx: Ctx) { this.s = new UnitsService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ units: await this.s.list(actorOf(req), parse(ListUnitsQuery, req.query).propertyId) }); };
  get = async (req: Request, res: Response) => { res.json({ unit: await this.s.get(actorOf(req), String(req.params.id)) }); };
  create = async (req: Request, res: Response) => { res.status(201).json({ unit: await this.s.create(actorOf(req), parse(CreateUnitDto, req.body), req) }); };
  bulkCreate = async (req: Request, res: Response) => { res.status(201).json({ units: await this.s.bulkCreate(actorOf(req), parse(BulkCreateDto, req.body), req) }); };
  update = async (req: Request, res: Response) => { res.json({ unit: await this.s.update(actorOf(req), String(req.params.id), parse(UpdateUnitDto, req.body), req) }); };
  bulkUpdate = async (req: Request, res: Response) => { res.json({ units: await this.s.bulkUpdate(actorOf(req), parse(BulkUpdateDto, req.body), req) }); };
}
