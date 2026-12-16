import { z } from 'zod';
import { day } from '../../shared/dates.js';
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'Date invalide').transform((s) => day(s));
export const CATEGORIES = ['Plomberie', 'Électricité', 'Rénovation', 'Entretien', 'Équipement', 'Serrurerie', 'Autre'] as const;
export const CreateExpenseDto = z.object({ propertyId: z.string().uuid(), unitId: z.string().uuid().optional(), category: z.string().trim().min(2).max(40), description: z.string().trim().min(3).max(300), amount: z.number().int().min(1).max(1_000_000_000), spentOn: date, proofUrl: z.string().url().max(500).startsWith('https://').optional() }).strict();
export const CancelExpenseDto = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
export const ListExpensesQuery = z.object({ propertyId: z.string().uuid().optional(), status: z.enum(['ACTIVE', 'CANCELLED']).optional() });
