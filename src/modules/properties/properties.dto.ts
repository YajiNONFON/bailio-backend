import { z } from 'zod';
const url = z.string().url().max(500).refine((u) => u.startsWith('https://'), 'URL https requise');
export const CreatePropertyDto = z.object({
  name: z.string().trim().min(2).max(100), kind: z.string().trim().min(2).max(40), address: z.string().trim().min(2).max(200), city: z.string().trim().min(2).max(100),
  photoUrl: url.nullish(), floors: z.number().int().min(1).max(60).default(1), builtYear: z.number().int().min(1800).max(2100).nullish(),
  dueDay: z.number().int().min(1).max(28).nullish(), advanceMonths: z.number().int().min(0).max(24).default(3), toleranceDays: z.number().int().min(0).max(31).default(5),
}).strict();
export const UpdatePropertyDto = CreatePropertyDto.partial();
