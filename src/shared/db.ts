import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../generated/client.js';

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;
export type DbLike = Db | Tx;
export { Prisma };
export interface SslOptions { mode?: 'verify' | 'no-verify' | 'off'; ca?: string }
/**
 * Réglage TLS de la connexion. Par défaut : aucun TLS en local ; certificat vérifié partout ailleurs.
 * Supabase signe avec sa propre autorité : fournir son certificat (DATABASE_CA_FILE, téléchargeable dans le tableau de bord)
 * ou, pour une simple démo, DATABASE_SSL=no-verify (connexion chiffrée mais serveur non authentifié).
 */
export function sslFor(url: string, o: SslOptions = {}): false | { rejectUnauthorized: boolean; ca?: string } {
  const host = new URL(url).hostname, local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const mode = o.mode ?? (local ? 'off' : 'verify');
  if (mode === 'off') return false;
  if (mode === 'no-verify') return { rejectUnauthorized: false };
  return { rejectUnauthorized: true, ...(o.ca ? { ca: o.ca } : {}) };
}
/** Seul point de connexion à la base. Postgres standard : fonctionne à l'identique sur Supabase, Render ou en local. */
export function createDb(url: string, o: SslOptions = {}): Db {
  const u = new URL(url); u.searchParams.delete('sslmode'); // le TLS est réglé explicitement ci-dessous (évite les ambiguïtés du pilote)
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: u.toString(), ssl: sslFor(url, o) }) });
}
