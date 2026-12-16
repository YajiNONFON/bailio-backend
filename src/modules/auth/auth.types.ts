import type { Role } from '../../generated/enums.js';
export interface SessionMeta { ip?: string; userAgent?: string }
export interface Tokens { access: string; refresh: string; csrf: string }
export interface PublicUser { id: string; role: Role; name: string; identifier: string; mustChangePassword: boolean }
export interface LoginResult { user: PublicUser; tokens: Tokens }
