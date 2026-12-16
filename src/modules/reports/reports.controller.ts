import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { ReportsService } from './reports.service.js';
import { PropertyMonthlyQuery, SummaryQuery, TenantLedgerQuery } from './reports.dto.js';

export class ReportsController {
  s: ReportsService;
  constructor(ctx: Ctx) { this.s = new ReportsService(ctx); }
  private csv = (res: Response, name: string, body: string) => { res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="${name}"`); res.send(body); };
  tenantLedger = async (req: Request, res: Response) => { const q = parse(TenantLedgerQuery, req.query), d = await this.s.tenantLedger(actorOf(req), q); q.format === 'csv' ? this.csv(res, 'bilan-locataire.csv', this.s.tenantLedgerCsv(d)) : res.json({ leases: d }); };
  propertyMonthly = async (req: Request, res: Response) => { const q = parse(PropertyMonthlyQuery, req.query), d = await this.s.propertyMonthly(actorOf(req), q); q.format === 'csv' ? this.csv(res, 'bilan-maison.csv', this.s.propertyMonthlyCsv(d)) : res.json({ months: d }); };
  summary = async (req: Request, res: Response) => { const q = parse(SummaryQuery, req.query), d = await this.s.summary(actorOf(req), q); q.format === 'csv' ? this.csv(res, 'synthese.csv', this.s.summaryCsv(d)) : res.json(d); };
}
