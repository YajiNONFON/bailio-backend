import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { randomToken } from '../../shared/crypto.js';
import { actorOf, clearAuthCookies, setAuthCookies } from '../../shared/security.js';
import { AuthService } from './auth.service.js';
import { BackupCodesDto, ChangePasswordDto, ForgotDto, LoginDto, RecoverDto, ResetDto } from './auth.dto.js';
import type { LoginResult } from './auth.types.js';

export class AuthController {
  private s: AuthService;
  constructor(private ctx: Ctx) { this.s = new AuthService(ctx); }
  private meta = (req: Request) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });
  private respond = (res: Response, r: LoginResult) => { setAuthCookies(this.ctx, res, r.tokens); res.json({ user: r.user, csrfToken: r.tokens.csrf }); };
  csrf = (req: Request, res: Response) => { const t = (req.cookies?.csrf as string) || randomToken(24); res.cookie('csrf', t, { secure: this.ctx.config.cookieSecure, sameSite: 'strict', httpOnly: false, path: '/', domain: this.ctx.config.COOKIE_DOMAIN }); res.json({ csrfToken: t }); };
  login = async (req: Request, res: Response) => { const b = parse(LoginDto, req.body); this.respond(res, await this.s.login(b.identifier, b.password, this.meta(req))); };
  refresh = async (req: Request, res: Response) => { this.respond(res, await this.s.refresh(req.cookies?.rt, this.meta(req))); };
  logout = async (req: Request, res: Response) => { await this.s.logout(req.cookies?.rt); clearAuthCookies(this.ctx, res); res.status(204).end(); };
  me = async (req: Request, res: Response) => { res.json({ user: await this.s.me(actorOf(req).id) }); };
  change = async (req: Request, res: Response) => { const b = parse(ChangePasswordDto, req.body); this.respond(res, await this.s.changePassword(actorOf(req).id, b.currentPassword, b.newPassword, this.meta(req))); };
  forgot = async (req: Request, res: Response) => { await this.s.forgot(parse(ForgotDto, req.body).email); res.status(204).end(); };
  reset = async (req: Request, res: Response) => { const b = parse(ResetDto, req.body); await this.s.reset(b.token, b.newPassword); res.status(204).end(); };
  recover = async (req: Request, res: Response) => { const b = parse(RecoverDto, req.body); await this.s.recover(b.identifier, b.code, b.newPassword); res.status(204).end(); };
  backup = async (req: Request, res: Response) => { res.json({ codes: await this.s.regenerateBackupCodes(actorOf(req).id, parse(BackupCodesDto, req.body).password) }); };
}
