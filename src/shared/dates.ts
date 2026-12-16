// Dates calendaires en UTC (jour sans heure). Évite tout décalage de fuseau.
export const day = (d: Date | string) => { const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
/** Ajoute des mois en conservant le jour d'ancrage (clampé au dernier jour du mois). */
export function addMonths(d: Date, n: number, anchorDay = d.getUTCDate()) {
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + n, y = Math.floor(t / 12), m = ((t % 12) + 12) % 12;
  return new Date(Date.UTC(y, m, Math.min(anchorDay, daysInMonth(y, m))));
}
export const startOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
export const iso = (d: Date) => d.toISOString().slice(0, 10);
