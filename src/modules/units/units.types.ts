import type { UnitStatus } from '../../generated/enums.js';
export interface UnitView { id: string; propertyId: string; number: string; type: string; floor: number; area: number; rent: number; advanceMonths: number; deposit: number; status: UnitStatus; fees: { label: string; amount: number }[]; tenantName: string | null }
