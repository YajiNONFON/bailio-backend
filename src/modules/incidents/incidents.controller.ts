import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { IncidentsService } from './incidents.service.js';
import { CommentDto, CreateIncidentDto, ListIncidentsQuery, StatusDto } from './incidents.dto.js';
export class IncidentsController {
  private s: IncidentsService;
  constructor(ctx: Ctx) { this.s = new IncidentsService(ctx); }
  private id = (req: Request) => String(req.params.id);
  list = async (req: Request, res: Response) => { res.json({ incidents: await this.s.list(actorOf(req), parse(ListIncidentsQuery, req.query)) }); };
  get = async (req: Request, res: Response) => { res.json(await this.s.get(actorOf(req), this.id(req))); };
  create = async (req: Request, res: Response) => { res.status(201).json({ incident: await this.s.create(actorOf(req), parse(CreateIncidentDto, req.body), req) }); };
  comment = async (req: Request, res: Response) => { res.status(201).json({ comment: await this.s.comment(actorOf(req), this.id(req), parse(CommentDto, req.body).text, req) }); };
  status = async (req: Request, res: Response) => { res.json({ incident: await this.s.setStatus(actorOf(req), this.id(req), parse(StatusDto, req.body).status, req) }); };
}
