import type { Request, Response } from 'express';
import type { Ctx } from '../../shared/context.js';
import { parse } from '../../shared/errors.js';
import { actorOf } from '../../shared/security.js';
import { UsersService } from './users.service.js';
import { ActiveDto, CreateUserDto, ListUsersQuery } from './users.dto.js';

export class UsersController {
  s: UsersService;
  constructor(ctx: Ctx) { this.s = new UsersService(ctx); }
  list = async (req: Request, res: Response) => { res.json({ users: await this.s.list(actorOf(req), parse(ListUsersQuery, req.query).role) }); };
  create = async (req: Request, res: Response) => { res.status(201).json(await this.s.create(actorOf(req), parse(CreateUserDto, req.body), req)); };
  reset = async (req: Request, res: Response) => { res.json(await this.s.resetPassword(actorOf(req), String(req.params.id), req)); };
  active = async (req: Request, res: Response) => { res.json({ user: await this.s.setActive(actorOf(req), String(req.params.id), parse(ActiveDto, req.body).active, req) }); };
}
