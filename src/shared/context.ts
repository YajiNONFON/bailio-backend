import type { Config } from './config.js';
import type { Db } from './db.js';
import type { Logger } from './logger.js';
import type { MailProvider } from './mail.js';
import type { StorageProvider } from './storage.js';
import type { Role } from '../generated/enums.js';

export interface Ctx { db: Db; config: Config; mail: MailProvider; storage: StorageProvider; log: Logger; now: () => Date }
/** Utilisateur authentifié + périmètre. propertyIds : null = toutes les maisons (propriétaire). */
export interface Actor { id: string; role: Role; name: string; propertyIds: string[] | null; mustChangePassword: boolean }
declare global { namespace Express { interface Request { actor?: Actor } } }
