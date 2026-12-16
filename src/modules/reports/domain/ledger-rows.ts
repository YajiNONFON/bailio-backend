import { iso, monthKey } from '../../../shared/dates.js';

const MN = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
export interface AllocIn { amount: number; payment: { id: string; paidOn: Date; mode: string; receiptNumber: string | null } }
export interface LineIn { type: 'RENT' | 'FEE'; amount: number; allocations: AllocIn[] }
export interface InstIn { id: string; periodStart: Date; periodEnd: Date; dueOn: Date; cancelled: boolean; lines: LineIn[] }
export type RowStatus = 'PAID' | 'PARTIAL' | 'LATE' | 'UPCOMING';
export interface LedgerRow { id: string; year: number; monthKey: string; period: string; due: string; rent: number; fees: number; total: number; paid: number; remaining: number; status: RowStatus; paidOn: string | null; mode: string | null; receipt: string | null }

const label = (s: Date, e: Date) => {
  const n = new Date(e.getTime() + 86_400_000), months = (n.getUTCFullYear() - s.getUTCFullYear()) * 12 + n.getUTCMonth() - s.getUTCMonth();
  return months <= 1 ? `${MN[s.getUTCMonth()]} ${s.getUTCFullYear()}` : `${MN[s.getUTCMonth()].slice(0, 4)}. ${s.getUTCFullYear()} – ${MN[e.getUTCMonth()].slice(0, 4)}. ${e.getUTCFullYear()}`;
};
/** Lignes du bilan : une par échéance, avec payé / reste dû et la dernière date de règlement (paiements annulés ignorés). */
export function ledgerRows(insts: InstIn[], now: Date): LedgerRow[] {
  return insts.filter((i) => !i.cancelled).sort((a, b) => a.periodStart.getTime() - b.periodStart.getTime()).map((i) => {
    const rent = i.lines.filter((l) => l.type === 'RENT').reduce((s, l) => s + l.amount, 0), fees = i.lines.filter((l) => l.type === 'FEE').reduce((s, l) => s + l.amount, 0);
    const byPay = new Map<string, { net: number; p: AllocIn['payment'] }>();
    for (const l of i.lines) for (const a of l.allocations) { const e = byPay.get(a.payment.id) ?? { net: 0, p: a.payment }; e.net += a.amount; byPay.set(a.payment.id, e); }
    const live = [...byPay.values()].filter((x) => x.net > 0).sort((a, b) => b.p.paidOn.getTime() - a.p.paidOn.getTime());
    const total = rent + fees, paid = [...byPay.values()].reduce((s, x) => s + x.net, 0);
    const status: RowStatus = paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : i.dueOn.getTime() < now.getTime() ? 'LATE' : 'UPCOMING';
    return { id: i.id, year: i.periodStart.getUTCFullYear(), monthKey: monthKey(i.periodStart), period: label(i.periodStart, i.periodEnd), due: iso(i.dueOn), rent, fees, total, paid, remaining: total - paid, status, paidOn: live[0] ? iso(live[0].p.paidOn) : null, mode: live[0]?.p.mode ?? null, receipt: live[0]?.p.receiptNumber ?? null };
  });
}
export const totals = (rows: { total: number; paid: number; remaining: number }[]) => ({ total: rows.reduce((s, r) => s + r.total, 0), paid: rows.reduce((s, r) => s + r.paid, 0), remaining: rows.reduce((s, r) => s + r.remaining, 0) });
export function toCsv(head: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => { const s = v === null ? '' : String(v); return /^[=+\-@\t\r]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : `"${s.replace(/"/g, '""')}"`; }; // neutralise l'injection de formules Excel
  return '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
}
