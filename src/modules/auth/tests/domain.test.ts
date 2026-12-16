import { describe, expect, it } from 'vitest';
import { afterFailure, isLocked } from '../domain/lockout.js';
import { checkNewPassword } from '../domain/password.js';

describe('verrouillage de compte', () => {
  const now = new Date('2026-11-25T10:00:00Z');
  it('compte les échecs puis verrouille au seuil', () => {
    expect(afterFailure(2, 5, 15, now)).toEqual({ failedAttempts: 3, lockedUntil: null });
    const s = afterFailure(4, 5, 15, now); expect(s.failedAttempts).toBe(0); expect(s.lockedUntil?.toISOString()).toBe('2026-11-25T10:15:00.000Z');
  });
  it('le verrou expire', () => { expect(isLocked(new Date('2026-11-25T10:15:00Z'), now)).toBe(true); expect(isLocked(new Date('2026-11-25T09:59:00Z'), now)).toBe(false); expect(isLocked(null, now)).toBe(false); });
});
describe('politique de mot de passe', () => {
  it('exige longueur, lettre et chiffre', () => { expect(checkNewPassword('court1', 'x')).not.toBeNull(); expect(checkNewPassword('uniquementlettres', 'x')).not.toBeNull(); expect(checkNewPassword('12345678901', 'x')).not.toBeNull(); expect(checkNewPassword('Motdepasse1', 'x')).toBeNull(); });
  it('refuse l’identifiant et l’ancien mot de passe', () => { expect(checkNewPassword('proprietaire1', 'proprietaire1')).not.toBeNull(); expect(checkNewPassword('Motdepasse1', 'x', 'Motdepasse1')).not.toBeNull(); });
});
