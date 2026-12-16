import { z } from 'zod';
export const CreateAnnouncementDto = z.object({ propertyId: z.string().uuid(), title: z.string().trim().min(2).max(80), text: z.string().trim().min(2).max(500) }).strict();
