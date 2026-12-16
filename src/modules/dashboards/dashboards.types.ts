export interface ManagerDashboard {
  kpis: { activeTenants: number; paidThisMonth: number; collectedThisMonth: number; expectedThisMonth: number; recoveryRate: number; occupancyRate: number; overdueTenants: number };
  cashflow: { month: string; income: number; expenses: number }[];
  composition: { rent: number; fees: number; unpaid: number };
  properties: { id: string; name: string; city: string; kind: string; photoUrl: string | null; units: number; occupied: number; expectedMonthly: number; late: number }[];
  featuredPropertyId: string | null;
  reminders: { id: string; title: string; detail: string; count: number }[];
  lateTenants: { leaseId: string; tenantId: string; name: string; unit: string; property: string; amount: number; periodsLate: number; phone: string | null }[];
  upcoming: { leaseId: string; title: string; detail: string; status: 'LATE' | 'DUE' | 'DECLARED'; dueOn: Date }[];
  outsideRevenue: { advancesReceived: number; depositsReceived: number };
}
export interface TenantDashboard {
  leases: { leaseId: string; property: string; unit: string; status: string; paidUntil: Date; overduePeriods: number; nextDue: { dueOn: Date; lines: { label: string; amount: number }[]; total: number } | null; advance: { initial: number; unpaid: number; projected: number; shortfall: number } }[];
  recentPayments: { id: string; amount: number; paidOn: Date; status: string; receiptNumber: string | null; unit: string }[];
}
