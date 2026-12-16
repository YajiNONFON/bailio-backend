import { z } from 'zod';
export const OccupancyQuery = z.object({ unitId: z.string().uuid() });
