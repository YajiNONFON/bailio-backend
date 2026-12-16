import { z } from 'zod';
import { day } from '../../shared/dates.js';
import { identifierRx } from '../users/users.dto.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ').refine((s) => !Number.isNaN(Date.parse(s)), 'Date invalide').transform((s) => day(s));
const money = z.number().int().min(0).max(1_000_000_000);
const fee = z.object({ label: z.string().trim().min(1).max(40), amount: money });
const newTenant = z.object({ name: z.string().trim().min(2).max(100), identifier: z.string().trim().toLowerCase().regex(identifierRx), phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/).optional() }).strict();
const existingTenant = z.object({ existingId: z.string().uuid() }).strict();
export const CreateLeaseDto = z.object({
  unitId: z.string().uuid(), tenant: z.union([existingTenant, newTenant]), startedOn: date, periodicity: z.enum(['MENSUELLE', 'TRIMESTRIELLE', 'SEMESTRIELLE', 'ANNUELLE']),
  dueDay: z.number().int().min(1).max(28).nullish(), endsOn: date.nullish(), rent: money.optional(), fees: z.array(fee).max(15).optional(), advanceAmount: money.optional(), depositAmount: money.optional(), entryPaid: z.boolean().default(true),
}).strict();
export const NoticeDto = z.object({ expectedDepartureOn: date }).strict();
export const RenewDto = z.object({ newEndsOn: date, rent: money.optional(), reason: z.string().trim().max(200).optional() }).strict();
export const RentChangeDto = z.object({ newRent: money.refine((n) => n > 0), reason: z.string().trim().max(200).optional() }).strict();
export const DepartureDto = z.object({ departedOn: date, repairs: money.default(0), notes: z.string().trim().max(500).optional() }).strict();
export const PreviewQuery = z.object({ departedOn: date.optional(), repairs: z.coerce.number().int().min(0).max(1_000_000_000).default(0) });
export const ListLeasesQuery = z.object({ propertyId: z.string().uuid().optional(), status: z.enum(['ACTIVE', 'ENDING', 'CLOSED']).optional(), late: z.enum(['true', 'false']).optional() });
