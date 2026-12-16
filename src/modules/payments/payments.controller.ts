import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { PaymentsService } from './payments.service.js';
import { CreatePaymentDto, CreateReportDto, IdempotencyHeader, ListPaymentsQuery, ListReportsQuery, RejectDto, ResolveReportDto, ReverseDto } from './payments.dto.js';

export class PaymentsController {
  s: PaymentsService;
  constructor(ctx: Ctx) { this.s = new PaymentsService(ctx); }
  private id = (req: Request) => String(req.params.id);
  list = async (req: Request, res: Response) => { res.json({ payments: await this.s.list(actorOf(req), parse(ListPaymentsQuery, req.query)) }); };
  get = async (req: Request, res: Response) => { res.json({ payment: await this.s.get(actorOf(req), this.id(req)) }); };
  create = async (req: Request, res: Response) => { const r = await this.s.create(actorOf(req), parse(CreatePaymentDto, req.body), parse(IdempotencyHeader, req.headers['idempotency-key']), req); res.status(r.replayed ? 200 : 201).json({ payment: r.payment, replayed: r.replayed }); };
  confirm = async (req: Request, res: Response) => { res.json({ payment: await this.s.confirm(actorOf(req), this.id(req), req) }); };
  reject = async (req: Request, res: Response) => { res.json({ payment: await this.s.reject(actorOf(req), this.id(req), parse(RejectDto, req.body).reason, req) }); };
  reverse = async (req: Request, res: Response) => { res.json({ payment: await this.s.reverse(actorOf(req), this.id(req), parse(ReverseDto, req.body).reason, req) }); };
  reports = async (req: Request, res: Response) => { res.json({ reports: await this.s.listReports(actorOf(req), parse(ListReportsQuery, req.query)) }); };
  createReport = async (req: Request, res: Response) => { res.status(201).json({ report: await this.s.createReport(actorOf(req), parse(CreateReportDto, req.body), req) }); };
  resolveReport = async (req: Request, res: Response) => { res.json(await this.s.resolveReport(actorOf(req), this.id(req), parse(ResolveReportDto, req.body).status, req)); };
}
