import { z } from 'zod';
import { day } from '../../shared/dates.js';
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'Date invalide').transform((s) => day(s));
const format = z.enum(['json', 'csv']).default('json');
export const TenantLedgerQuery = z.object({ tenantId: z.string().uuid(), leaseId: z.string().uuid().optional(), format });
export const PropertyMonthlyQuery = z.object({ propertyId: z.string().uuid(), from: date.optional(), to: date.optional(), format });
export const SummaryQuery = z.object({ propertyId: z.string().uuid().optional(), from: date, to: date, format }).refine((q) => !q.from || !q.to || q.to.getTime() >= q.from.getTime(), { message: 'La fin précède le début', path: ['to'] });
