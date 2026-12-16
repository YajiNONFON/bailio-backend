import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// DATABASE_URL : connexion utilisée par l'application ET par les migrations.
// Supabase : utiliser la connexion directe ou le « session pooler » (pas de fonctionnalité propre à Supabase).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://app:app@localhost:5432/immo' },
});
