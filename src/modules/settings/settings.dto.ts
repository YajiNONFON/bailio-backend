import { z } from 'zod';
export const SettingsDto = z.object({
  platformName: z.string().trim().min(2).max(60), primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/), currency: z.enum(['FCFA', 'EUR']), vocabulary: z.enum(['Locataire', 'Résident']),
  periodicities: z.object({ MENSUELLE: z.boolean(), TRIMESTRIELLE: z.boolean(), SEMESTRIELLE: z.boolean(), ANNUELLE: z.boolean() }).strict(),
  modules: z.object({ announcements: z.boolean(), expenses: z.boolean(), deposit: z.boolean(), reports: z.boolean() }).strict(),
  noticeDays: z.number().int().min(0).max(365), toleranceDays: z.number().int().min(0).max(31), advanceMonths: z.number().int().min(0).max(24), dueDay: z.number().int().min(1).max(28).nullable(),
  notifications: z.object({ app: z.boolean(), email: z.boolean(), whatsapp: z.boolean() }).strict(), feeCatalog: z.array(z.string().trim().min(1).max(40)).max(30),
}).strict();
