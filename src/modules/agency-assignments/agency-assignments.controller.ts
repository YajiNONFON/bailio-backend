import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { AssignmentsService } from './agency-assignments.service.js';
import { AssignDto, ListAssignmentsQuery } from './agency-assignments.dto.js';

export class AssignmentsController {
  private s: AssignmentsService;
  constructor(ctx: Ctx) { this.s = new AssignmentsService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ assignments: await this.s.list(actorOf(req), parse(ListAssignmentsQuery, req.query).propertyId) }); };
  assign = async (req: Request, res: Response) => { const b = parse(AssignDto, req.body); res.status(201).json({ assignment: await this.s.assign(actorOf(req), b.propertyId, b.agencyId, req) }); };
  end = async (req: Request, res: Response) => { res.json({ assignment: await this.s.end(actorOf(req), String(req.params.id), req) }); };
}
