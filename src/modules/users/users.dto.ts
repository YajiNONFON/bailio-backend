import { z } from 'zod';
export const identifierRx = /^[a-z0-9][a-z0-9._-]{2,39}$/;
export const CreateUserDto = z.object({
  role: z.enum(['AGENCY', 'TENANT']), name: z.string().trim().min(2).max(100),
  identifier: z.string().trim().toLowerCase().regex(identifierRx, 'Identifiant : 3 à 40 caractères (lettres minuscules, chiffres, . _ -)'),
  phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/).optional(), email: z.string().trim().toLowerCase().email().optional(),
}).strict();
export const ListUsersQuery = z.object({ role: z.enum(['AGENCY', 'TENANT']).optional() });
export const ActiveDto = z.object({ active: z.boolean() }).strict();
