import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Ctx } from './context.js';
import { AppError, notFound } from './errors.js';
import { csrfGuard, limiter } from './security.js';
import { createAuthModule } from '../modules/auth/auth.routes.js';
import { createUsersModule } from '../modules/users/users.routes.js';
import { createPropertiesModule } from '../modules/properties/properties.routes.js';
import { createAssignmentsModule } from '../modules/agency-assignments/agency-assignments.routes.js';
import { createUnitsModule } from '../modules/units/units.routes.js';
import { createLeasesModule } from '../modules/leases/leases.routes.js';
import { createOccupanciesModule } from '../modules/occupancies/occupancies.routes.js';
import { createLedgerModule } from '../modules/ledger/ledger.routes.js';
import { createPaymentsModule } from '../modules/payments/payments.routes.js';
import { createIncidentsModule } from '../modules/incidents/incidents.routes.js';
import { createAnnouncementsModule } from '../modules/announcements/announcements.routes.js';
import { createExpensesModule } from '../modules/expenses/expenses.routes.js';
import { createReportsModule } from '../modules/reports/reports.routes.js';
import { createNotificationsModule } from '../modules/notifications/notifications.routes.js';
import { createDashboardsModule } from '../modules/dashboards/dashboards.routes.js';
import { createSettingsModule } from '../modules/settings/settings.routes.js';
import { createAuditModule } from '../modules/audit/audit.routes.js';
import { createUploadsModule } from '../modules/uploads/uploads.routes.js';

export function createApp(ctx: Ctx) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.config.TRUST_PROXY);
  app.use((req, res, next) => { res.setHeader('X-Request-Id', (req.id = randomUUID())); next(); });
  app.use(pinoHttp({ logger: ctx.log, genReqId: (req) => req.id as string, autoLogging: ctx.config.NODE_ENV !== 'test', serializers: { req: (r) => ({ id: r.id, method: r.method, url: String(r.url).split('?')[0] }), res: (r) => ({ status: r.statusCode }) } }));
  app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, frameguard: { action: 'deny' }, crossOriginResourcePolicy: { policy: 'same-site' }, hsts: ctx.config.isProd ? { maxAge: 63072000, includeSubDomains: true, preload: true } : false }));
  app.use(cors({ origin: (o, cb) => cb(null, !o || ctx.config.corsOrigins.includes(o)), credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'], maxAge: 600 }));
  app.use(express.json({ limit: '100kb', strict: true }));
  app.use(cookieParser());
  app.use(limiter(ctx, 60_000, 300));
  app.use('/api', csrfGuard(ctx));

  app.get('/health', async (_req, res) => { await ctx.db.$queryRaw`SELECT 1`; res.json({ status: 'ok' }); });
  const m = (path: string, r: express.Router) => app.use(`/api/${path}`, r);
  m('auth', createAuthModule(ctx));
  m('users', createUsersModule(ctx));
  m('properties', createPropertiesModule(ctx));
  m('assignments', createAssignmentsModule(ctx));
  m('units', createUnitsModule(ctx));
  m('leases', createLeasesModule(ctx));
  m('occupancies', createOccupanciesModule(ctx));
  m('ledger', createLedgerModule(ctx));
  m('payments', createPaymentsModule(ctx));
  m('incidents', createIncidentsModule(ctx));
  m('announcements', createAnnouncementsModule(ctx));
  m('expenses', createExpensesModule(ctx));
  m('reports', createReportsModule(ctx));
  m('notifications', createNotificationsModule(ctx));
  m('dashboard', createDashboardsModule(ctx));
  m('settings', createSettingsModule(ctx));
  m('audit', createAuditModule(ctx));
  m('uploads', createUploadsModule(ctx));

  app.use((_req, _res, next) => next(notFound('Route inconnue')));
  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof AppError) return void res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    const e = err as { type?: string; status?: number; code?: string };
    if (e.type === 'entity.too.large') return void res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Requête trop volumineuse' } });
    if (e.type === 'entity.parse.failed') return void res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'JSON invalide' } });
    if (e.code === 'P2002') return void res.status(409).json({ error: { code: 'CONFLICT', message: 'Cet enregistrement existe déjà' } });
    if (e.code === 'P2025') return void res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ressource introuvable' } });
    ctx.log.error({ err, reqId: req.id }, 'erreur serveur');
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Erreur interne', requestId: req.id } });
  };
  app.use(onError);
  return app;
}
declare global { namespace Express { interface Request { id?: string } } }
