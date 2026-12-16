import { describe, expect, it } from 'vitest';
import { advanceProjection, exitSettlement } from '../domain/advance.js';

describe('avance : projection ≠ solde réel', () => {
  it('exemple du PRD : 150 000 reçus, 100 000 d’impayés → projection 50 000, avance initiale inchangée', () => {
    expect(advanceProjection(150_000, 100_000)).toEqual({ initial: 150_000, unpaid: 100_000, projected: 50_000, shortfall: 0 });
  });
  it('signale un déficit quand les impayés dépassent l’avance', () => { expect(advanceProjection(150_000, 200_000)).toMatchObject({ projected: -50_000, shortfall: 50_000 }); });
});
describe('décompte de sortie', () => {
  it('3 mois d’avance, 2 mois d’impayés → le propriétaire rend 1 mois', () => {
    const s = exitSettlement({ advance: 450_000, deposit: 0, unpaidRent: 300_000, unpaidFees: 0, repairs: 0 });
    expect(s).toMatchObject({ advanceApplied: 300_000, advanceRefund: 150_000, tenantOwes: 0, netToTenant: 150_000 });
  });
  it('3 mois d’avance, 4 mois d’impayés → le locataire doit 1 mois', () => {
    const s = exitSettlement({ advance: 450_000, deposit: 0, unpaidRent: 600_000, unpaidFees: 0, repairs: 0 });
    expect(s).toMatchObject({ advanceApplied: 450_000, advanceRefund: 0, tenantOwes: 150_000, netToTenant: -150_000 });
  });
  it('les frais impayés sont déduits comme les loyers', () => {
    expect(exitSettlement({ advance: 100_000, deposit: 0, unpaidRent: 50_000, unpaidFees: 20_000, repairs: 0 }).advanceRefund).toBe(30_000);
  });
  it('la remise en état est retenue sur la caution, puis réclamée au-delà', () => {
    expect(exitSettlement({ advance: 0, deposit: 150_000, unpaidRent: 0, unpaidFees: 0, repairs: 25_000 })).toMatchObject({ depositRetained: 25_000, depositRefund: 125_000, repairsOverDeposit: 0, netToTenant: 125_000 });
    expect(exitSettlement({ advance: 0, deposit: 10_000, unpaidRent: 0, unpaidFees: 0, repairs: 25_000 })).toMatchObject({ depositRefund: 0, repairsOverDeposit: 15_000, netToTenant: -15_000 });
  });
});
