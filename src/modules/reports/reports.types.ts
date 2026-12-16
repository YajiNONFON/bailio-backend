export type { LedgerRow } from './domain/ledger-rows.js';
export interface PeriodTotals { expected: number; rentCollected: number; feesCollected: number; unpaid: number }
export interface SummaryRow extends PeriodTotals { propertyId: string; propertyName: string; expenses: number | null; result: number | null }
