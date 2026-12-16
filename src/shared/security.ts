import type { CookieOptions, NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { SignJWT, jwtVerify } from 'jose';
import type { Ctx, Actor } from './context.js';
import { forbidden, tooMany, unauthorized } from './errors.js';
import { safeEqual } from './crypto.js';
import type { Role } from '../generated/enums.js';

const ISS = 'immo-gestion', AUD = 'immo-gestion-api';
const key = (c: Ctx) => new TextEncoder().encode(c.config.JWT_SECRET);
export const signAccess = (c: Ctx, userId: string, role: Role) => new SignJWT({ role }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuer(ISS).setAudience(AUD).setIssuedAt().setExpirationTime(`${c.config.ACCESS_TTL_MIN}m`).sign(key(c));
export async function verifyAccess(c: Ctx, token: string): Promise<{ sub: string } | null> {
  try { const { payload } = await jwtVerify(token, key(c), { issuer: ISS, audience: AUD, algorithms: ['HS256'] }); return payload.sub ? { sub: payload.sub } : null; } catch { return null; }
}

const base = (c: Ctx): CookieOptions => ({ secure: c.config.cookieSecure, sameSite: 'strict', domain: c.config.COOKIE_DOMAIN });
export function setAuthCookies(c: Ctx, res: Response, t: { access: string; refresh: string; csrf: string }) {
  res.cookie('at', t.access, { ...base(c), httpOnly: true, path: '/', maxAge: c.config.ACCESS_TTL_MIN * 60_000 });
  res.cookie('rt', t.refresh, { ...base(c), httpOnly: true, path: '/api/auth', maxAge: c.config.REFRESH_TTL_DAYS * 86_400_000 });
  res.cookie('csrf', t.csrf, { ...base(c), httpOnly: false, path: '/', maxAge: c.config.REFRESH_TTL_DAYS * 86_400_000 });
}
export function clearAuthCookies(c: Ctx, res: Response) {
  res.clearCookie('at', { ...base(c), httpOnly: true, path: '/' });
  res.clearCookie('rt', { ...base(c), httpOnly: true, path: '/api/auth' });
  res.clearCookie('csrf', { ...base(c), path: '/' });
}

/** Charge l'utilisateur et son périmètre à CHAQUE requête : un retrait d'agence ou une désactivation est immédiat. */
const MUST_CHANGE_OK = ['/api/auth/change-password', '/api/auth/logout', '/api/auth/me'];
export const authenticate = (c: Ctx): RequestHandler => async (req, _res, next) => {
  const token = req.cookies?.at as string | undefined;
  const claims = token ? await verifyAccess(c, token) : null;
  if (!claims) return next(unauthorized());
  const u = await c.db.user.findUnique({ where: { id: claims.sub }, select: { id: true, role: true, name: true, active: true, mustChangePassword: true } });
  if (!u || !u.active) return next(unauthorized());
  let propertyIds: string[] | null = null;
  if (u.role === 'AGENCY') propertyIds = (await c.db.agencyAssignment.findMany({ where: { agencyId: u.id, status: 'ACTIVE' }, select: { propertyId: true } })).map((a) => a.propertyId);
  else if (u.role === 'TENANT') propertyIds = [];
  if (u.mustChangePassword && !MUST_CHANGE_OK.includes(req.baseUrl + req.path) && !MUST_CHANGE_OK.includes(req.originalUrl.split('?')[0])) return next(forbidden('Vous devez d’abord choisir un nouveau mot de passe'));
  req.actor = { id: u.id, role: u.role, name: u.name, propertyIds, mustChangePassword: u.mustChangePassword };
  next();
};
export const requireRole = (...roles: Role[]): RequestHandler => (req, _res, next) => (req.actor && roles.includes(req.actor.role) ? next() : next(forbidden()));
export const actorOf = (req: Request): Actor => { if (!req.actor) throw unauthorized(); return req.actor; };

/** Protection CSRF : contrôle de l'origine + jeton en double soumission pour toute requête authentifiée par cookie. */
const PUBLIC_POST = ['/api/auth/login', '/api/auth/forgot', '/api/auth/reset', '/api/auth/recover'];
export const csrfGuard = (c: Ctx): RequestHandler => (req: Request, _res: Response, next: NextFunction) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !c.config.corsOrigins.includes(origin)) return next(forbidden('Origine non autorisée'));
  if (PUBLIC_POST.includes(req.path.startsWith('/api') ? req.path : req.originalUrl.split('?')[0])) return next();
  if (req.cookies?.at || req.cookies?.rt) {
    const h = req.headers['x-csrf-token'], ck = req.cookies?.csrf;
    if (typeof h !== 'string' || typeof ck !== 'string' || !safeEqual(h, ck)) return next(forbidden('Jeton CSRF invalide'));
  }
  next();
};

export const limiter = (c: Ctx, windowMs: number, limit: number) => rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => !c.config.RATE_LIMIT_ENABLED, handler: (_q, _s, next) => next(tooMany()) });
