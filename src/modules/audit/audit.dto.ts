import { z } from 'zod';
export const AuditQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), before: z.string().datetime().optional(), result: z.enum(['OK', 'ECHEC']).optional() });
