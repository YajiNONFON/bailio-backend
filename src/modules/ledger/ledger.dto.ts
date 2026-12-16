import { z } from 'zod';
export const LeaseParam = z.object({ leaseId: z.string().uuid() });
