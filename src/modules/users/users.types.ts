import type { Role } from '../../generated/enums.js';
export interface ManagedUserRow { id: string; role: Role; name: string; identifier: string; phone: string | null; email: string | null; active: boolean; mustChangePassword: boolean; lastLoginAt: Date | null; createdAt: Date }
export interface CreatedUser { user: ManagedUserRow; oneTimePassword: string; expiresAt: Date }
