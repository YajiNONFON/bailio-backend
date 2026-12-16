// Porte d'audit des dépendances : échoue sur toute vulnérabilité élevée ou critique des dépendances de production,
// sauf exceptions documentées ci-dessous (à réexaminer à chaque mise à jour de Prisma).
import { execSync } from 'node:child_process';

const ACCEPTED = {
  // « effect » n'est tiré que par l'outil en ligne de commande de Prisma (prisma generate / migrate), exécuté en développement et en CI.
  // Il n'est jamais chargé par le serveur en production. À supprimer dès qu'une version corrigée de Prisma existe.
  'GHSA-7589-6fvf-x4pw': 'ReDoS dans effect (outil CLI de Prisma uniquement, hors exécution serveur)',
};
let raw = '';
try { raw = execSync('npm audit --omit=dev --json', { encoding: 'utf8' }); } catch (e) { raw = e.stdout?.toString() ?? ''; }
const report = JSON.parse(raw || '{}');
// Chaque paquet signalé hérite des avis de ses dépendances : il suffit donc d'examiner les avis eux-mêmes (entrées « via » de type objet).
const advisories = new Map();
for (const v of Object.values(report.vulnerabilities ?? {})) for (const a of v.via ?? []) if (typeof a === 'object' && ['high', 'critical'].includes(a.severity)) advisories.set(a.url?.split('/').pop() ?? a.title, a);
const refused = [...advisories].filter(([id]) => !ACCEPTED[id]);
for (const [id] of advisories) if (ACCEPTED[id]) console.log(`Exception documentée : ${id} — ${ACCEPTED[id]}`);
if (refused.length) { console.error(`Vulnérabilités non acceptées :\n${refused.map(([id, a]) => `  ${id} (${a.severity}) ${a.title}`).join('\n')}`); process.exit(1); }
console.log('Audit des dépendances : aucune vulnérabilité élevée ou critique non documentée.');
