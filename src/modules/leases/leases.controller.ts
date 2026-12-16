import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { LeasesService } from './leases.service.js';
import { CreateLeaseDto, DepartureDto, ListLeasesQuery, NoticeDto, PreviewQuery, RenewDto, RentChangeDto } from './leases.dto.js';

export class LeasesController {
  s: LeasesService;
  constructor(ctx: Ctx) { this.s = new LeasesService(ctx); }
  private id = (req: Request) => String(req.params.id);
  list = async (req: Request, res: Response) => { res.json({ leases: await this.s.list(actorOf(req), parse(ListLeasesQuery, req.query)) }); };
  get = async (req: Request, res: Response) => { res.json(await this.s.get(actorOf(req), this.id(req))); };
  create = async (req: Request, res: Response) => { res.status(201).json(await this.s.create(actorOf(req), parse(CreateLeaseDto, req.body), req)); };
  notice = async (req: Request, res: Response) => { res.json(await this.s.notice(actorOf(req), this.id(req), parse(NoticeDto, req.body), req)); };
  renew = async (req: Request, res: Response) => { res.json(await this.s.renew(actorOf(req), this.id(req), parse(RenewDto, req.body), req)); };
  rent = async (req: Request, res: Response) => { res.json(await this.s.changeRent(actorOf(req), this.id(req), parse(RentChangeDto, req.body), req)); };
  preview = async (req: Request, res: Response) => { res.json(await this.s.exitPreview(actorOf(req), this.id(req), parse(PreviewQuery, req.query))); };
  depart = async (req: Request, res: Response) => { res.json(await this.s.confirmDeparture(actorOf(req), this.id(req), parse(DepartureDto, req.body), req)); };
}
