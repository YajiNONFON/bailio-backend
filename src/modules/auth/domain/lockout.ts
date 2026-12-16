export interface LockState { failedAttempts: number; lockedUntil: Date | null }
/** État après un échec de connexion : verrouillage temporaire une fois le seuil atteint. */
export function afterFailure(attempts: number, threshold: number, minutes: number, now: Date): LockState {
  const n = attempts + 1;
  return n >= threshold ? { failedAttempts: 0, lockedUntil: new Date(now.getTime() + minutes * 60_000) } : { failedAttempts: n, lockedUntil: null };
}
export const isLocked = (lockedUntil: Date | null, now: Date) => !!lockedUntil && lockedUntil.getTime() > now.getTime();
