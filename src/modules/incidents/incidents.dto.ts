import { z } from 'zod';
export const CreateIncidentDto = z.object({ unitId: z.string().uuid(), category: z.string().trim().min(2).max(40), description: z.string().trim().min(5).max(1000), urgency: z.enum(['NORMALE', 'URGENTE']).default('NORMALE') }).strict();
export const CommentDto = z.object({ text: z.string().trim().min(1).max(1000) }).strict();
export const StatusDto = z.object({ status: z.enum(['SIGNALE', 'PRIS_EN_COMPTE', 'EN_COURS', 'RESOLU']) }).strict();
export const ListIncidentsQuery = z.object({ status: z.enum(['SIGNALE', 'PRIS_EN_COMPTE', 'EN_COURS', 'RESOLU']).optional(), unitId: z.string().uuid().optional() });
