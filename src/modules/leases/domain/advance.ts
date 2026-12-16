/** Projection indicative : ce n'est PAS un solde réel. L'avance enregistrée reste inchangée pendant le bail. */
export function advanceProjection(advanceReceived: number, unpaid: number) {
  return { initial: advanceReceived, unpaid, projected: advanceReceived - unpaid, shortfall: Math.max(0, unpaid - advanceReceived) };
}
export interface SettlementInput { advance: number; deposit: number; unpaidRent: number; unpaidFees: number; repairs: number }
export interface Settlement { advance: number; unpaidRent: number; unpaidFees: number; advanceApplied: number; advanceRefund: number; tenantOwes: number; deposit: number; repairs: number; depositRetained: number; depositRefund: number; repairsOverDeposit: number; netToTenant: number }
/** Décompte définitif à la sortie : avance − impayés, puis caution − remise en état. net > 0 : le propriétaire rend ; net < 0 : le locataire doit. */
export function exitSettlement(i: SettlementInput): Settlement {
  const unpaid = i.unpaidRent + i.unpaidFees;
  const advanceApplied = Math.min(i.advance, unpaid), advanceRefund = i.advance - advanceApplied, tenantOwes = unpaid - advanceApplied;
  const depositRetained = Math.min(i.deposit, i.repairs), depositRefund = i.deposit - depositRetained, repairsOverDeposit = i.repairs - depositRetained;
  return { advance: i.advance, unpaidRent: i.unpaidRent, unpaidFees: i.unpaidFees, advanceApplied, advanceRefund, tenantOwes, deposit: i.deposit, repairs: i.repairs, depositRetained, depositRefund, repairsOverDeposit, netToTenant: advanceRefund + depositRefund - tenantOwes - repairsOverDeposit };
}
