// Initialise une installation : crée le compte propriétaire et ses codes de secours (affichés UNE seule fois).
// Usage : OWNER_IDENTIFIER=mamadou OWNER_NAME="Mamadou Diallo" OWNER_EMAIL=m@exemple.com OWNER_PASSWORD='...' npm run db:seed
// Ajouter DEMO_DATA=true pour charger un jeu de données de démonstration (JAMAIS sur une installation client).
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/shared/config.js';
import { createDb } from '../src/shared/db.js';
import { backupCodes, hashPassword, sha256 } from '../src/shared/crypto.js';
import { passwordPolicy } from '../src/shared/crypto.js';

const config = loadConfig(), db = createDb(config.DATABASE_URL, { mode: config.DATABASE_SSL, ca: config.DATABASE_CA_FILE ? readFileSync(config.DATABASE_CA_FILE, 'utf8') : undefined });
const id = (process.env.OWNER_IDENTIFIER ?? '').trim().toLowerCase(), pw = process.env.OWNER_PASSWORD ?? '';
if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(id) || !passwordPolicy(pw) || !process.env.OWNER_NAME) { console.error('Renseignez OWNER_IDENTIFIER, OWNER_NAME et OWNER_PASSWORD (8+ caractères, lettres et chiffres).'); process.exit(1); }
if (await db.user.findFirst({ where: { role: 'OWNER' } })) { console.error('Un propriétaire existe déjà : cette installation est dédiée à un seul propriétaire.'); process.exit(1); }
const owner = await db.user.create({ data: { role: 'OWNER', identifier: id, name: process.env.OWNER_NAME, email: process.env.OWNER_EMAIL?.toLowerCase(), passwordHash: await hashPassword(pw) } });
const codes = backupCodes();
await db.recoveryCode.createMany({ data: codes.map((c) => ({ userId: owner.id, codeHash: sha256(c) })) });
console.log(`\nPropriétaire créé : ${id}\n\nCODES DE SECOURS (à conserver, affichés une seule fois) :\n${codes.map((c) => `  ${c}`).join('\n')}\n`);

if (process.env.DEMO_DATA === 'true') {
  const agency = await db.user.create({ data: { role: 'AGENCY', identifier: 'agence', name: 'Agence Baobab', passwordHash: await hashPassword('Demo@2026') } });
  const p = await db.property.create({ data: { name: 'Résidence Téranga', kind: 'Immeuble', address: 'Rue 12, Mermoz', city: 'Dakar', floors: 3, dueDay: 5 } });
  await db.agencyAssignment.create({ data: { propertyId: p.id, agencyId: agency.id, assignedById: owner.id } });
  for (let i = 1; i <= 6; i++) await db.unit.create({ data: { propertyId: p.id, number: `A${i}`, type: 'Appartement', rent: 150_000, deposit: 150_000, advanceMonths: 3, fees: { create: [{ label: 'Eau', amount: 5_000 }, { label: 'Électricité', amount: 12_000 }] } } });
  console.log('Données de démonstration chargées (agence / Demo@2026).');
}
await db.$disconnect();
