import pino from 'pino';
// Les secrets ne sont jamais journalisés (cookies, en-têtes d'autorisation, mots de passe, jetons).
export const createLogger = (level: string) => pino({ level, redact: { paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]', '*.password', '*.newPassword', '*.currentPassword', '*.token', '*.code'], censor: '[masqué]' } });
export type Logger = ReturnType<typeof createLogger>;
