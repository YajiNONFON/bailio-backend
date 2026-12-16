import { z } from 'zod';
const password = z.string().min(1).max(128);
export const LoginDto = z.object({ identifier: z.string().trim().toLowerCase().min(3).max(64), password }).strict();
export const ChangePasswordDto = z.object({ currentPassword: password, newPassword: password }).strict();
export const ForgotDto = z.object({ email: z.string().trim().toLowerCase().email().max(200) }).strict();
export const ResetDto = z.object({ token: z.string().min(20).max(200), newPassword: password }).strict();
export const RecoverDto = z.object({ identifier: z.string().trim().toLowerCase().min(3).max(64), code: z.string().trim().toUpperCase().min(8).max(20), newPassword: password }).strict();
export const BackupCodesDto = z.object({ password }).strict();
