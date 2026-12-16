import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { loadConfig } from './shared/config.js';
import { createDb } from './shared/db.js';
import { createLogger } from './shared/logger.js';
import { createMail } from './shared/mail.js';
import { createStorage } from './shared/storage.js';
import { createApp } from './shared/app.js';

const config = loadConfig();
const log = createLogger(config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL, { mode: config.DATABASE_SSL, ca: config.DATABASE_CA_FILE ? readFileSync(config.DATABASE_CA_FILE, 'utf8') : undefined });
const app = createApp({ db, config, log, mail: createMail(config, log), storage: createStorage(config), now: () => new Date() });
const server = app.listen(config.PORT, () => log.info(`API prête sur le port ${config.PORT}`));
const stop = async () => { server.close(); await db.$disconnect(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
