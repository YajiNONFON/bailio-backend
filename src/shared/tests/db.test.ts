import { describe, expect, it } from 'vitest';
import { sslFor } from '../db.js';

describe('TLS vers la base', () => {
  it('aucun TLS en local, certificat vérifié ailleurs', () => {
    expect(sslFor('postgresql://u:p@localhost:5432/x')).toBe(false);
    expect(sslFor('postgresql://u:p@db.abc.supabase.co:5432/x')).toEqual({ rejectUnauthorized: true });
  });
  it('accepte un certificat d’autorité (Supabase) ou un mode démo explicite', () => {
    expect(sslFor('postgresql://u:p@db.abc.supabase.co:5432/x', { ca: 'PEM' })).toEqual({ rejectUnauthorized: true, ca: 'PEM' });
    expect(sslFor('postgresql://u:p@db.abc.supabase.co:5432/x', { mode: 'no-verify' })).toEqual({ rejectUnauthorized: false });
    expect(sslFor('postgresql://u:p@db.abc.supabase.co:5432/x', { mode: 'off' })).toBe(false);
  });
});
