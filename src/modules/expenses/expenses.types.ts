import type { ExpenseStatus } from '../../generated/enums.js';
export interface ExpenseView { id: string; propertyId: string; propertyName: string; unitId: string | null; category: string; description: string; amount: number; spentOn: Date; proofUrl: string | null; status: ExpenseStatus; cancelReason: string | null }
