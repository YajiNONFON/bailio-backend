import { z } from 'zod';
import { day } from '../../shared/dates.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'Date invalide').transform((s) => day(s));
const mode = z.enum(['CASH', 'TRANSFER', 'MOBILE_MONEY']);
const money = z.number().int().min(1).max(1_000_000_000);
export const CreatePaymentDto = z.object({
  leaseId: z.string().uuid(), mode, paidOn: date, reference: z.string().trim().max(80).optional(), proofUrl: z.string().url().max(500).startsWith('https://').optional(),
  lines: z.array(z.object({ lineId: z.string().uuid(), amount: money }).strict()).min(1).max(60).optional(), amount: money.optional(), record: z.boolean().default(false),
}).strict().refine((d) => (d.lines ? 1 : 0) + (d.amount ? 1 : 0) === 1, { message: 'Indiquez soit des lignes, soit un montant' }).refine((d) => !d.paidOn || d.paidOn.getTime() <= Date.now() + 86_400_000, { message: 'Date de paiement dans le futur', path: ['paidOn'] });
export const IdempotencyHeader = z.string().trim().min(8).max(100).optional();
export const RejectDto = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
export const ReverseDto = RejectDto;
export const ListPaymentsQuery = z.object({ status: z.enum(['DECLARED', 'CONFIRMED', 'REJECTED', 'REVERSED']).optional(), leaseId: z.string().uuid().optional(), propertyId: z.string().uuid().optional() });
export const CreateReportDto = z.object({ leaseId: z.string().uuid(), amount: money, paidOn: date, mode, description: z.string().trim().min(3).max(500) }).strict();
export const ResolveReportDto = z.object({ status: z.enum(['RESOLVED', 'DISMISSED']) }).strict();
export const ListReportsQuery = z.object({ status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).optional() });
