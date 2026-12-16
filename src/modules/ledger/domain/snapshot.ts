import { advanceProjection } from '../../leases/domain/advance.js';
import { overduePeriods, paidUntil } from '../../leases/domain/schedule.js';

export interface LineIn { id: string; type: 'RENT' | 'FEE'; label: string; amount: number; position: number }
export interface InstIn { id: string; periodStart: Date; periodEnd: Date; dueOn: Date; cancelled: boolean; lines: LineIn[] }
export interface EntryIn { type: string; amount: number }
export type InstStatus = 'PAID' | 'PARTIAL' | 'UNPAID' | 'CANCELLED';
export interface InstOut extends Omit<InstIn, 'lines'> { lines: (LineIn & { paid: number; remaining: number })[]; total: number; paid: number; remaining: number; status: InstStatus }
export interface Snapshot { installments: InstOut[]; unpaid: number; paidUntil: Date; overduePeriods: number; advance: ReturnType<typeof advanceProjection>; depositReceived: number }

/** Soldes recalculés à partir des échéances, des affectations (ajout seul) et du registre. Rien n'est stocké comme solde modifiable. */
export function buildSnapshot(a: { installments: InstIn[]; sums: Map<string, number>; entries: EntryIn[]; leaseStart: Date; now: Date; toleranceDays: number }): Snapshot {
  const installments = [...a.installments].sort((x, y) => x.periodStart.getTime() - y.periodStart.getTime()).map((i): InstOut => {
    const lines = i.lines.sort((x, y) => x.position - y.position).map((l) => { const paid = a.sums.get(l.id) ?? 0; return { ...l, paid, remaining: l.amount - paid }; });
    const total = lines.reduce((s, l) => s + l.amount, 0), paid = lines.reduce((s, l) => s + l.paid, 0);
    return { ...i, lines, total, paid, remaining: total - paid, status: i.cancelled ? 'CANCELLED' : paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID' };
  });
  const sum = (t: string) => a.entries.filter((e) => e.type === t).reduce((s, e) => s + e.amount, 0);
  const unpaid = installments.filter((i) => !i.cancelled && i.dueOn.getTime() < a.now.getTime()).reduce((s, i) => s + i.remaining, 0);
  return { installments, unpaid, paidUntil: paidUntil(installments, a.leaseStart), overduePeriods: overduePeriods(installments, a.now, a.toleranceDays), advance: advanceProjection(sum('ADVANCE_IN'), unpaid), depositReceived: sum('DEPOSIT_IN') };
}
