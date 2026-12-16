import { z } from 'zod';
export const AssignDto = z.object({ propertyId: z.string().uuid(), agencyId: z.string().uuid() }).strict();
export const ListAssignmentsQuery = z.object({ propertyId: z.string().uuid() });
