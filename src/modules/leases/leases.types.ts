import type { LeaseStatus, Periodicity } from '../../generated/enums.js';
export interface LeaseView {
  id: string; status: LeaseStatus; startedOn: Date; endsOn: Date | null; dueDay: number | null; periodicity: Periodicity;
  rent: number; fees: { label: string; amount: number }[]; advanceAmount: number; depositAmount: number;
  noticeGivenOn: Date | null; expectedDepartureOn: Date | null; closedOn: Date | null;
  tenant: { id: string; name: string; phone: string | null }; unit: { id: string; number: string; type: string; propertyId: string; propertyName: string };
  paidUntil: Date; overduePeriods: number; unpaid: number; advance: { initial: number; unpaid: number; projected: number; shortfall: number }; expiredStillOccupied: boolean;
}
