import type { PaymentMode, PaymentStatus, Role } from '../../generated/enums.js';
export interface PaymentView {
  id: string; leaseId: string; amount: number; paidOn: Date; mode: PaymentMode; status: PaymentStatus; reference: string | null; receiptNumber: string | null; proofUrl: string | null;
  declaredBy: { id: string; name: string; role: Role }; confirmedBy: { id: string; name: string; role: Role } | null; confirmedAt: Date | null; rejectedReason: string | null;
  tenant: { id: string; name: string }; unit: { id: string; label: string }; property: { id: string; name: string }; createdAt: Date;
}
