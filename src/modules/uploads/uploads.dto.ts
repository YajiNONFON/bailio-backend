import { z } from 'zod';
export const SignDto = z.object({ folder: z.enum(['proofs', 'photos', 'logos']) }).strict();
